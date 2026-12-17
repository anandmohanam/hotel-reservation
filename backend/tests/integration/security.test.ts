import { describe, expect, it } from 'vitest';
import { LoginAttemptModel } from '../../src/models/loginAttempt.model';
import { SessionModel } from '../../src/models/session.model';
import { createUser } from '../../src/services/auth.service';
import { api, authHeaders, createTestRoomType, createTestUser, day, TEST_UA, useTestDatabase } from '../helpers';

useTestDatabase();

const PASSWORD = 'correct-horse-1';

async function makeAccount(email = 'locked@test.local') {
  await createUser({ name: 'Lock Test', email, password: PASSWORD }, 'guest');
  return email;
}

const login = (email: string, password: string, ua = TEST_UA) =>
  api().post('/api/auth/login').set('User-Agent', ua).send({ email, password });

/** Pulls the session + CSRF values out of a login response's Set-Cookie headers. */
function cookiesFrom(res: { headers: Record<string, unknown> }) {
  const raw = (res.headers['set-cookie'] as string[] | undefined) ?? [];
  const get = (name: string) => raw.find((c) => c.startsWith(`${name}=`));
  const value = (c?: string) => c?.split(';')[0]?.split('=')[1] ?? '';
  return { raw, session: get('gih_session'), csrf: get('gih_csrf'), token: value(get('gih_session')), csrfToken: value(get('gih_csrf')) };
}

describe('brute-force protection: lock after 3 wrong passwords', () => {
  it('locks the account for 2 minutes on the 3rd wrong password, even for the right password', async () => {
    const email = await makeAccount();

    const first = await login(email, 'wrong-1');
    expect(first.status).toBe(401);
    expect(first.body.error.details.attemptsRemaining).toBe(2);

    const second = await login(email, 'wrong-2');
    expect(second.status).toBe(401);
    expect(second.body.error.details.attemptsRemaining).toBe(1);

    const third = await login(email, 'wrong-3');
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe('ACCOUNT_LOCKED');
    expect(third.body.error.message).toMatch(/locked for 2 minutes/);
    const retryAfter = Number(third.headers['retry-after']);
    expect(retryAfter).toBeGreaterThan(100);
    expect(retryAfter).toBeLessThanOrEqual(120);

    // The correct password does not help while locked.
    const correctWhileLocked = await login(email, PASSWORD);
    expect(correctWhileLocked.status).toBe(429);
    expect(correctWhileLocked.headers['set-cookie']).toBeUndefined();
  });

  it('unlocks once the 2 minutes have passed', async () => {
    const email = await makeAccount();
    for (const p of ['a', 'b', 'c']) await login(email, p);
    expect((await login(email, PASSWORD)).status).toBe(429);

    // Simulate the lock expiring.
    await LoginAttemptModel.updateOne({ _id: email }, { $set: { lockUntil: new Date(Date.now() - 1000) } });

    const ok = await login(email, PASSWORD);
    expect(ok.status).toBe(200);
    // Successful login clears the counter entirely.
    expect(await LoginAttemptModel.findById(email)).toBeNull();
  });

  it('resets the counter after a successful login', async () => {
    const email = await makeAccount();
    await login(email, 'wrong-1');
    await login(email, 'wrong-2');
    expect((await login(email, PASSWORD)).status).toBe(200);
    // Two more wrong attempts are allowed again without a lock.
    expect((await login(email, 'wrong-3')).status).toBe(401);
    expect((await login(email, 'wrong-4')).status).toBe(401);
  });

  it('cannot be bypassed with parallel guesses: at most 3 attempts are evaluated', async () => {
    const email = await makeAccount();
    const results = await Promise.all(Array.from({ length: 15 }, (_, i) => login(email, `guess-${i}`)));
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 401).length).toBeLessThanOrEqual(2);
    expect(statuses.filter((s) => s === 429).length).toBeGreaterThanOrEqual(13);
    expect((await login(email, PASSWORD)).status).toBe(429);
  });

  it('treats unknown emails exactly like real ones (no account enumeration)', async () => {
    const real = await makeAccount('real@test.local');
    const fake = 'nobody@test.local';
    const r1 = await login(real, 'nope');
    const f1 = await login(fake, 'nope');
    expect(f1.status).toBe(r1.status);
    expect(f1.body.error.message).toBe(r1.body.error.message);
    await login(fake, 'nope');
    expect((await login(fake, 'nope')).body.error.code).toBe('ACCOUNT_LOCKED');
  });
});

describe('session hijacking protection', () => {
  it('issues the session as an httpOnly, SameSite=Strict cookie and never in the JSON body', async () => {
    const email = await makeAccount('cookie@test.local');
    const res = await login(email, PASSWORD);
    expect(res.status).toBe(200);
    const { session, csrf } = cookiesFrom(res);
    expect(session).toMatch(/HttpOnly/i);
    expect(session).toMatch(/SameSite=Strict/i);
    expect(session).toMatch(/Path=\//);
    expect(csrf).not.toMatch(/HttpOnly/i); // the SPA must read it to send X-CSRF-Token
    expect(JSON.stringify(res.body)).not.toContain(cookiesFrom(res).token);
  });

  it('stores only a hash of the session token in the database', async () => {
    const email = await makeAccount('hash@test.local');
    const { token } = cookiesFrom(await login(email, PASSWORD));
    const stored = await SessionModel.find().lean();
    expect(stored).toHaveLength(1);
    expect(stored[0]!._id).not.toBe(token);
    expect(stored[0]!._id).toMatch(/^[a-f0-9]{64}$/);
  });

  it('issues a brand-new session on every login (no session fixation)', async () => {
    const email = await makeAccount('fixation@test.local');
    const a = cookiesFrom(await login(email, PASSWORD)).token;
    const b = cookiesFrom(await login(email, PASSWORD)).token;
    expect(a).not.toBe(b);
  });

  it('revokes the session on logout, so a copied cookie stops working', async () => {
    const { auth } = await createTestUser();
    expect((await api().get('/api/auth/me').set(auth)).status).toBe(200);
    expect((await api().post('/api/auth/logout').set(auth)).status).toBe(200);
    // The stolen/copied cookie is now useless.
    expect((await api().get('/api/auth/me').set(auth)).status).toBe(401);
  });

  it('logout-all revokes every session of the user', async () => {
    const { user, auth } = await createTestUser();
    const second = await login(user.email, 'password123', TEST_UA);
    const other = cookiesFrom(second);
    await api().post('/api/auth/logout-all').set(auth).expect(200);
    expect((await api().get('/api/auth/me').set(authHeaders(other.token, other.csrfToken))).status).toBe(401);
  });

  it('rejects and revokes a session replayed from a different browser (User-Agent mismatch)', async () => {
    const { auth } = await createTestUser();
    const stolen = { ...auth, 'User-Agent': 'attacker-browser/1.0' };
    expect((await api().get('/api/auth/me').set(stolen)).status).toBe(401);
    // Revoked for the real user too: they must sign in again (and the thief is locked out).
    expect((await api().get('/api/auth/me').set(auth)).status).toBe(401);
  });

  it('expires idle sessions', async () => {
    const { auth } = await createTestUser();
    await SessionModel.updateMany({}, { $set: { lastSeenAt: new Date(Date.now() - 31 * 60 * 1000) } });
    expect((await api().get('/api/auth/me').set(auth)).status).toBe(401);
  });

  it('requires the CSRF token for state-changing requests', async () => {
    const { auth } = await createTestUser();
    const room = await createTestRoomType({ totalInventory: 2 });
    const body = { roomTypeId: room.id, checkIn: day(3), checkOut: day(4), guestCount: 1 };

    const { 'X-CSRF-Token': _omit, ...noCsrf } = auth;
    const missing = await api().post('/api/reservations').set(noCsrf).send(body);
    expect(missing.status).toBe(403);
    expect(missing.body.error.code).toBe('CSRF_FAILED');

    const forged = await api().post('/api/reservations').set({ ...auth, 'X-CSRF-Token': 'forged-token' }).send(body);
    expect(forged.status).toBe(403);

    expect((await api().post('/api/reservations').set(auth).send(body)).status).toBe(201);
  });

  it('blocks state-changing requests from foreign origins', async () => {
    const email = await makeAccount('origin@test.local');
    const res = await api()
      .post('/api/auth/login')
      .set('Origin', 'https://evil.example')
      .send({ email, password: PASSWORD });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
  });
});

describe('clickjacking and security headers', () => {
  it('forbids framing of every response', async () => {
    const res = await api().get('/api/room-types');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cache-control']).toBe('no-store');
  });
});

describe('DoS hardening', () => {
  it('rejects oversized request bodies', async () => {
    const res = await api()
      .post('/api/auth/register')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ name: 'x'.repeat(30_000), email: 'big@test.local', password: 'password123' }));
    expect(res.status).toBe(413);
  });
});
