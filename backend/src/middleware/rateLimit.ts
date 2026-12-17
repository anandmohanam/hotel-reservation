import type { Request } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { env } from '../config/env';
import type { ApiFailure } from '../types/api';

/**
 * Request-rate limits (DoS / abuse). Counters are in-process: cheap enough that a flood is
 * rejected before touching the database. With several API instances, plug in a shared store
 * (e.g. rate-limit-redis) so limits are global; the per-account login lockout is already
 * global because it lives in MongoDB.
 */
function limiter(windowMs: number, limit: number, keyGenerator?: (req: Request) => string) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test',
    ...(keyGenerator ? { keyGenerator } : {}),
    handler: (_req, res) => {
      const body: ApiFailure = {
        success: false,
        error: { code: 'RATE_LIMITED', message: 'Too many requests, please slow down' },
      };
      res.status(429).json(body);
    },
  });
}

const byIp = (req: Request) => ipKeyGenerator(req.ip ?? '');
/** Signed-in callers are limited per user (an attacker can't dodge it by rotating IPs). */
const byUserOrIp = (req: Request) => (req.user ? `user:${req.user.id}` : byIp(req));

/** Login/register per IP: stops one client spraying passwords across many accounts. */
export const authLimiter = limiter(15 * 60 * 1000, 20, byIp);
/** Booking attempts per user. */
export const bookingLimiter = limiter(60 * 1000, 10, byUserOrIp);
/** Availability search runs aggregations; keep it bounded per client. */
export const searchLimiter = limiter(60 * 1000, 60, byIp);
/** General ceiling for the whole API, per IP. */
export const apiLimiter = limiter(60 * 1000, 300, byIp);
