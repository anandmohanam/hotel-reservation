import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express, { type Express } from 'express';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { apiLimiter } from './middleware/rateLimit';
import { noStore, originCheck, securityHeaders, shedLoad } from './middleware/security';
import { apiRouter, healthRouter } from './routes';
import { logger } from './utils/logger';

export function createApp(): Express {
  const app = express();

  // Behind a load balancer / reverse proxy: trust the first hop for client IPs (rate limiting).
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Clickjacking + general hardening headers (see middleware/security.ts).
  app.use(securityHeaders);
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((o) => o.trim()),
      credentials: true, // session cookie
      allowedHeaders: ['Content-Type', 'Idempotency-Key', 'X-CSRF-Token'],
      exposedHeaders: ['Idempotent-Replayed', 'X-Request-Id', 'Retry-After'],
    }),
  );
  // Small body cap: no endpoint needs more, and big bodies are a cheap DoS vector.
  app.use(express.json({ limit: '20kb' }));
  app.use(cookieParser());
  app.use(
    pinoHttp({
      logger,
      // Correlation id: reuse the one from the load balancer if present.
      genReqId: (req, res) => {
        const id = (req.headers['x-request-id'] as string | undefined) ?? randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url?.startsWith('/health') ?? false },
    }),
  );

  app.use('/health', healthRouter);
  // Order matters: shed load and rate-limit before doing any real work.
  app.use('/api', shedLoad, apiLimiter, originCheck, noStore, apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
