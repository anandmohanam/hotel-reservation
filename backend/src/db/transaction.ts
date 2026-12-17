import mongoose, { type ClientSession } from 'mongoose';
import { AppError } from '../utils/errors';
import { logger } from '../utils/logger';

export interface TransactionOptions {
  /** Total attempts for transient errors (write conflicts, primary step-down). */
  maxAttempts?: number;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function hasLabel(err: unknown, label: string): boolean {
  return err instanceof mongoose.mongo.MongoError && err.hasErrorLabel(label);
}

/** Exponential backoff with full jitter so competing requests don't retry in lock-step. */
function backoffMs(attempt: number): number {
  const cap = Math.min(400, 25 * 2 ** attempt);
  return Math.floor(Math.random() * cap);
}

/**
 * Runs `work` in a snapshot-isolated, majority-committed transaction with *bounded* retries.
 *
 * - TransientTransactionError (e.g. WriteConflict when two bookings touch the same night)
 *   re-runs the whole callback against fresh data, so conditions are re-evaluated.
 * - UnknownTransactionCommitResult retries only the commit (commit is idempotent).
 * - Domain errors (AppError) abort immediately and are never retried.
 * - After `maxAttempts` the caller gets 503 BUSY_RETRY_LATER instead of waiting indefinitely
 *   (the driver's own withTransaction would keep retrying for up to 120s).
 */
export async function runInTransaction<T>(
  work: (session: ClientSession) => Promise<T>,
  { maxAttempts = 6 }: TransactionOptions = {},
): Promise<T> {
  const session = await mongoose.startSession();
  try {
    for (let attempt = 1; ; attempt++) {
      session.startTransaction({
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' },
        readPreference: 'primary',
        maxCommitTimeMS: 5_000,
      });
      try {
        const result = await work(session);
        await commitWithRetry(session);
        return result;
      } catch (err) {
        if (session.inTransaction()) {
          await session.abortTransaction().catch(() => undefined);
        }
        if (hasLabel(err, 'TransientTransactionError')) {
          if (attempt < maxAttempts) {
            logger.debug({ attempt }, 'transient transaction error, retrying');
            await sleep(backoffMs(attempt));
            continue;
          }
          logger.warn({ attempt }, 'transaction retries exhausted');
          throw new AppError(503, 'BUSY_RETRY_LATER', 'The system is busy, please retry shortly');
        }
        throw err;
      }
    }
  } finally {
    await session.endSession();
  }
}

async function commitWithRetry(session: ClientSession, attempts = 3): Promise<void> {
  for (let i = 1; ; i++) {
    try {
      await session.commitTransaction();
      return;
    } catch (err) {
      if (hasLabel(err, 'UnknownTransactionCommitResult') && i < attempts) continue;
      throw err;
    }
  }
}

export function isDuplicateKeyError(err: unknown, field?: string): boolean {
  if (!(err instanceof mongoose.mongo.MongoServerError) || err.code !== 11000) return false;
  if (!field) return true;
  const keyPattern = (err as { keyPattern?: Record<string, unknown> }).keyPattern ?? {};
  return field in keyPattern;
}
