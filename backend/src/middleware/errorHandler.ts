import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import type { ApiFailure } from '../types/api';
import { AppError } from '../utils/errors';
import { isDuplicateKeyError } from '../db/transaction';

function send(res: Response, req: Request, status: number, error: ApiFailure['error']): void {
  const body: ApiFailure = { success: false, error, requestId: String(req.id ?? '') || undefined };
  res.status(status).json(body);
}

export function notFoundHandler(req: Request, res: Response): void {
  send(res, req, 404, { code: 'NOT_FOUND', message: `Route ${req.method} ${req.path} not found` });
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    if (err.status === 503) res.setHeader('Retry-After', '1');
    const retryAfter = (err.details as { retryAfterSeconds?: number } | undefined)?.retryAfterSeconds;
    if (retryAfter) res.setHeader('Retry-After', String(retryAfter));
    return send(res, req, err.status, { code: err.code, message: err.message, details: err.details });
  }
  if (err instanceof mongoose.Error.CastError) {
    return send(res, req, 400, { code: 'VALIDATION_ERROR', message: `Invalid ${err.path}` });
  }
  if (err instanceof mongoose.Error.ValidationError) {
    return send(res, req, 400, { code: 'VALIDATION_ERROR', message: err.message });
  }
  if (isDuplicateKeyError(err)) {
    return send(res, req, 409, { code: 'DUPLICATE', message: 'A record with the same unique value already exists' });
  }
  // Body-parser errors carry an HTTP status: oversized (413), malformed JSON (400), bad charset (415)...
  const httpErr = err as { status?: number; type?: string; expose?: boolean };
  if (typeof httpErr.status === 'number' && httpErr.status >= 400 && httpErr.status < 500 && httpErr.expose) {
    if (httpErr.type === 'entity.too.large') {
      return send(res, req, 413, { code: 'VALIDATION_ERROR', message: 'Request body is too large' });
    }
    if (httpErr.type === 'entity.parse.failed') {
      return send(res, req, 400, { code: 'VALIDATION_ERROR', message: 'Malformed JSON body' });
    }
    return send(res, req, httpErr.status, { code: 'VALIDATION_ERROR', message: 'Invalid request' });
  }
  req.log?.error({ err }, 'unhandled error');
  send(res, req, 500, { code: 'INTERNAL_ERROR', message: 'Something went wrong' });
}
