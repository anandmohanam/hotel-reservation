import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Types } from 'mongoose';
import { env } from '../config/env';
import { SessionModel } from '../models/session.model';
import type { AuthUser } from '../types/domain';
import { logger } from '../utils/logger';

export interface ClientContext {
  userAgent: string;
  ip: string | null;
}

export interface IssuedSession {
  /** Goes into the httpOnly session cookie. Never stored in plain text. */
  token: string;
  /** Readable by the SPA; must be echoed in X-CSRF-Token on state-changing requests. */
  csrfToken: string;
  expiresAt: Date;
}

export interface ResolvedSession {
  id: string;
  user: AuthUser;
  csrfHash: string;
}

/** Don't write lastSeenAt on every request; once a minute is plenty for the idle timeout. */
const TOUCH_INTERVAL_MS = 60 * 1000;

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');

/**
 * Issues a brand-new session. Called on every successful sign-in, so a session id planted
 * before login (session fixation) is never reused.
 */
export async function createSession(user: AuthUser, ctx: ClientContext, now = new Date()): Promise<IssuedSession> {
  const token = newToken();
  const csrfToken = newToken();
  const expiresAt = new Date(now.getTime() + env.SESSION_TTL_HOURS * 60 * 60 * 1000);
  await SessionModel.create({
    _id: sha256(token),
    user: new Types.ObjectId(user.id),
    role: user.role,
    email: user.email,
    name: user.name,
    csrfHash: sha256(csrfToken),
    userAgentHash: sha256(ctx.userAgent),
    ip: ctx.ip,
    createdAt: now,
    lastSeenAt: now,
    expiresAt,
    revokedAt: null,
  });
  return { token, csrfToken, expiresAt };
}

/**
 * Looks up a session from its cookie token and enforces: not revoked, not past its absolute
 * lifetime, not idle for too long, and presented by the same User-Agent that created it.
 * A User-Agent mismatch is treated as a stolen cookie and revokes the session outright.
 */
export async function resolveSession(token: string, ctx: ClientContext, now = new Date()): Promise<ResolvedSession | null> {
  const id = sha256(token);
  const s = await SessionModel.findById(id).lean();
  if (!s || s.revokedAt || s.expiresAt <= now) return null;

  const idleLimit = new Date(now.getTime() - env.SESSION_IDLE_MINUTES * 60 * 1000);
  if (s.lastSeenAt < idleLimit) {
    await SessionModel.updateOne({ _id: id }, { $set: { revokedAt: now } });
    return null;
  }
  if (s.userAgentHash !== sha256(ctx.userAgent)) {
    logger.warn({ sessionUser: s.user.toString(), ip: ctx.ip }, 'session presented by a different user agent; revoking');
    await SessionModel.updateOne({ _id: id }, { $set: { revokedAt: now } });
    return null;
  }
  if (now.getTime() - s.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    await SessionModel.updateOne({ _id: id }, { $set: { lastSeenAt: now } });
  }
  return {
    id,
    csrfHash: s.csrfHash,
    user: { id: s.user.toString(), role: s.role, email: s.email, name: s.name },
  };
}

export async function revokeSession(id: string): Promise<void> {
  await SessionModel.updateOne({ _id: id }, { $set: { revokedAt: new Date() } });
}

export async function revokeAllSessions(userId: string): Promise<number> {
  const res = await SessionModel.updateMany({ user: userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
  return res.modifiedCount;
}

/** Constant-time comparison of the X-CSRF-Token header against the session's stored hash. */
export function csrfMatches(headerValue: string | undefined, csrfHash: string): boolean {
  if (!headerValue) return false;
  const a = Buffer.from(sha256(headerValue), 'hex');
  const b = Buffer.from(csrfHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
