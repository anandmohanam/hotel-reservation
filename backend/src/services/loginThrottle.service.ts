import { env } from '../config/env';
import { LoginAttemptModel } from '../models/loginAttempt.model';
import { AppError } from '../utils/errors';

/** Failures older than this no longer count towards a lock. */
const WINDOW_MS = 15 * 60 * 1000;
const EPOCH = new Date(0);

export function lockedError(lockUntil: Date, now = new Date()): AppError {
  const retryAfterSeconds = Math.max(1, Math.ceil((lockUntil.getTime() - now.getTime()) / 1000));
  const minutes = Math.ceil(retryAfterSeconds / 60);
  return new AppError(
    429,
    'ACCOUNT_LOCKED',
    `Too many failed sign-in attempts. This account is locked for ${minutes} minute${minutes === 1 ? '' : 's'}. ` +
      'Please try again later.',
    { retryAfterSeconds, lockedUntil: lockUntil.toISOString() },
  );
}

/**
 * Reserves one login attempt for `email` *before* the password is checked, in a single atomic
 * update. Because the counter is incremented first, N parallel guesses cannot all slip through
 * before the lock is written: only attempts numbered 1..LOGIN_MAX_ATTEMPTS ever reach bcrypt;
 * any beyond that lock the account immediately.
 *
 * Returns the attempt number within the current window. Throws 429 ACCOUNT_LOCKED when locked.
 */
export async function beginLoginAttempt(email: string, now = new Date()): Promise<number> {
  const max = env.LOGIN_MAX_ATTEMPTS;
  const lockEnd = new Date(now.getTime() + env.LOGIN_LOCK_MINUTES * 60 * 1000);
  const windowLimit = new Date(now.getTime() - WINDOW_MS);
  const windowEnd = new Date(now.getTime() + WINDOW_MS);

  const currentlyLocked = { $gt: [{ $ifNull: ['$lockUntil', EPOCH] }, now] };
  // Start a fresh window if the old one is stale or a previous lock has run out.
  const startFresh = {
    $or: [{ $lt: [{ $ifNull: ['$windowStart', EPOCH] }, windowLimit] }, { $ne: [{ $ifNull: ['$lockUntil', null] }, null] }],
  };

  const doc = await LoginAttemptModel.findOneAndUpdate(
    { _id: email },
    [
      { $set: { _locked: currentlyLocked } },
      {
        $set: {
          count: { $cond: ['$_locked', '$count', { $cond: [startFresh, 1, { $add: [{ $ifNull: ['$count', 0] }, 1] }] }] },
          windowStart: { $cond: ['$_locked', '$windowStart', { $cond: [startFresh, now, '$windowStart'] }] },
          lockUntil: { $cond: ['$_locked', '$lockUntil', null] },
        },
      },
      // More attempts than allowed arrived at once: lock straight away.
      { $set: { lockUntil: { $cond: [{ $and: [{ $not: ['$_locked'] }, { $gt: ['$count', max] }] }, lockEnd, '$lockUntil'] } } },
      { $set: { expiresAt: { $max: [{ $ifNull: ['$lockUntil', now] }, windowEnd] } } },
      { $unset: '_locked' },
    ],
    { upsert: true, returnDocument: 'after', updatePipeline: true },
  ).lean();

  if (doc?.lockUntil && doc.lockUntil > now) throw lockedError(doc.lockUntil, now);
  return doc?.count ?? 1;
}

/**
 * Records that attempt number `attempt` used a wrong password. The attempt that reaches the
 * limit locks the account. Returns how many attempts remain, or the lock error to throw.
 */
export async function recordFailedLogin(
  email: string,
  attempt: number,
  now = new Date(),
): Promise<{ remaining: number; lock?: AppError }> {
  const remaining = Math.max(0, env.LOGIN_MAX_ATTEMPTS - attempt);
  if (remaining > 0) return { remaining };

  const lockUntil = new Date(now.getTime() + env.LOGIN_LOCK_MINUTES * 60 * 1000);
  await LoginAttemptModel.updateOne(
    { _id: email },
    { $set: { lockUntil, expiresAt: new Date(lockUntil.getTime() + WINDOW_MS) } },
  );
  return { remaining: 0, lock: lockedError(lockUntil, now) };
}

/** A correct password clears the counter. */
export async function clearLoginAttempts(email: string): Promise<void> {
  await LoginAttemptModel.deleteOne({ _id: email });
}
