import type { Response } from 'express';
import type { ApiSuccess, PaginationMeta } from '../types/api';

export function sendOk<T>(res: Response, data: T, status = 200, meta?: PaginationMeta): void {
  const body: ApiSuccess<T> = meta ? { success: true, data, meta } : { success: true, data };
  res.status(status).json(body);
}
