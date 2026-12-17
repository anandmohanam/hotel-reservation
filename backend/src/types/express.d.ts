import type { AuthUser } from './domain';

declare global {
  namespace Express {
    interface Request {
      /** Set by `authenticate` middleware from a valid server-side session. */
      user?: AuthUser;
      /** The session backing this request (sha256 of the cookie token). */
      authSession?: { id: string };
      /** Set by `validate` middleware: parsed & coerced request parts. */
      validated?: { body?: unknown; query?: unknown; params?: unknown };
    }
  }
}

export {};
