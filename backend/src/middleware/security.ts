import { monitorEventLoopDelay } from 'node:perf_hooks';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { env } from '../config/env';
import type { ApiFailure } from '../types/api';
import { logger } from '../utils/logger';

/**
 * Security headers for every API response.
 * - Clickjacking: X-Frame-Options: DENY + CSP frame-ancestors 'none' (nothing may frame us).
 * - The API only returns JSON, so the CSP can forbid everything else outright.
 */
export const securityHeaders = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"], formAction: ["'none'"] },
  },
  frameguard: { action: 'deny' },
  crossOriginResourcePolicy: { policy: 'same-site' },
  referrerPolicy: { policy: 'no-referrer' },
  strictTransportSecurity: env.NODE_ENV === 'production' ? { maxAge: 15552000, includeSubDomains: true } : false,
});

/** Responses carrying personal data must not be kept by shared caches or the browser. */
export function noStore(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store');
  next();
}

const allowedOrigins = new Set(env.CORS_ORIGIN.split(',').map((o) => o.trim()));

/**
 * CSRF defence in depth: browsers always send Origin on cross-site POST/PATCH/DELETE. If it is
 * present and not one of our front-ends, refuse. (Login/register have no session yet, so this
 * is what protects them from login-CSRF.) Requests without Origin (curl, server-to-server)
 * pass through and still need a valid session + CSRF token where applicable.
 */
export function originCheck(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  const origin = req.get('origin');
  if (origin && !allowedOrigins.has(origin)) {
    const body: ApiFailure = { success: false, error: { code: 'ORIGIN_NOT_ALLOWED', message: 'Cross-site request blocked' } };
    res.status(403).json(body);
    return;
  }
  next();
}

/**
 * Load shedding: when the event loop is saturated (traffic spike / DoS), answering a quick
 * 503 is far better than queueing requests until everything times out. The p99 event-loop
 * delay is sampled every second; shedding starts only after SUSTAINED overload (several
 * consecutive bad seconds), so one-off spikes such as startup or a single password hash don't
 * reject real users. Health probes are never shed.
 */
const OVERLOAD_SAMPLES_TO_TRIP = 3;
let overloaded = false;
export function startLoadMonitor(): () => void {
  if (env.MAX_EVENT_LOOP_LAG_MS <= 0 || env.NODE_ENV === 'test') return () => undefined;
  const histogram = monitorEventLoopDelay({ resolution: 20 });
  histogram.enable();
  let badSamples = 0;
  const timer = setInterval(() => {
    const p99Ms = histogram.percentile(99) / 1e6;
    histogram.reset();
    badSamples = p99Ms > env.MAX_EVENT_LOOP_LAG_MS ? badSamples + 1 : 0;
    const next = badSamples >= OVERLOAD_SAMPLES_TO_TRIP;
    if (next !== overloaded) logger.warn({ p99Ms: Math.round(p99Ms) }, next ? 'overloaded: shedding load' : 'load back to normal');
    overloaded = next;
  }, 1000);
  timer.unref();
  return () => {
    clearInterval(timer);
    histogram.disable();
  };
}

export function shedLoad(_req: Request, res: Response, next: NextFunction): void {
  if (!overloaded) return next();
  res.setHeader('Retry-After', '2');
  const body: ApiFailure = { success: false, error: { code: 'SERVER_BUSY', message: 'Server is busy, please retry shortly' } };
  res.status(503).json(body);
}
