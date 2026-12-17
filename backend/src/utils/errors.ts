export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'EMAIL_TAKEN'
  | 'INVALID_CREDENTIALS'
  | 'ROOM_TYPE_INACTIVE'
  | 'CAPACITY_EXCEEDED'
  | 'ROOM_UNAVAILABLE'
  | 'INVALID_STATUS_TRANSITION'
  | 'CANCELLATION_NOT_ALLOWED'
  | 'CHECK_IN_NOT_ALLOWED'
  | 'CHECK_OUT_NOT_ALLOWED'
  | 'INVENTORY_BELOW_BOOKED'
  | 'DUPLICATE'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'BUSY_RETRY_LATER'
  | 'RATE_LIMITED'
  | 'ACCOUNT_LOCKED'
  | 'CSRF_FAILED'
  | 'ORIGIN_NOT_ALLOWED'
  | 'SERVER_BUSY'
  | 'INTERNAL_ERROR';

/** An expected, client-facing error. Anything else is treated as a 500. */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const badRequest = (code: ErrorCode, message: string, details?: unknown) =>
  new AppError(400, code, message, details);
export const unauthorized = (message = 'Authentication required') => new AppError(401, 'UNAUTHENTICATED', message);
export const forbidden = (message = 'You do not have access to this resource') =>
  new AppError(403, 'FORBIDDEN', message);
export const notFound = (what: string) => new AppError(404, 'NOT_FOUND', `${what} not found`);
export const conflict = (code: ErrorCode, message: string, details?: unknown) =>
  new AppError(409, code, message, details);
