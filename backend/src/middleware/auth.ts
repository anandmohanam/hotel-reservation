import type { CookieOptions, NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { csrfMatches, resolveSession, type ClientContext, type IssuedSession } from '../services/session.service';
import { STAFF_ROLES, type AuthUser, type UserRole } from '../types/domain';
import { AppError, forbidden, unauthorized } from '../utils/errors';

const secure = env.NODE_ENV === 'production';
/**
 * `__Host-` prefixed cookies (production, HTTPS) are only accepted by browsers when Secure,
 * Path=/ and without Domain — so a sibling sub-domain can't overwrite them.
 */
export const SESSION_COOKIE = secure ? '__Host-gih_session' : 'gih_session';
export const CSRF_COOKIE = secure ? '__Host-gih_csrf' : 'gih_csrf';
export const CSRF_HEADER = 'x-csrf-token';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function cookieOptions(expires: Date, httpOnly: boolean): CookieOptions {
  // SameSite=Strict: the browser never attaches the cookie to requests started by other sites.
  return { httpOnly, secure, sameSite: 'strict', path: '/', expires };
}

export function setSessionCookies(res: Response, session: IssuedSession): void {
  // httpOnly: page JavaScript (including any injected script) cannot read the session token.
  res.cookie(SESSION_COOKIE, session.token, cookieOptions(session.expiresAt, true));
  res.cookie(CSRF_COOKIE, session.csrfToken, cookieOptions(session.expiresAt, false));
}

export function clearSessionCookies(res: Response): void {
  const opts = { path: '/', secure, sameSite: 'strict' as const };
  res.clearCookie(SESSION_COOKIE, { ...opts, httpOnly: true });
  res.clearCookie(CSRF_COOKIE, opts);
}

export function clientContext(req: Request): ClientContext {
  return { userAgent: req.get('user-agent') ?? '', ip: req.ip ?? null };
}

/**
 * Resolves the session cookie against the sessions collection (shared by all API instances)
 * and, for state-changing requests, requires the per-session CSRF token header.
 */
export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token: unknown = req.cookies?.[SESSION_COOKIE];
    if (typeof token !== 'string' || token.length < 20) return next(unauthorized());

    const session = await resolveSession(token, clientContext(req));
    if (!session) {
      clearSessionCookies(res);
      return next(unauthorized('Your session has expired. Please sign in again.'));
    }
    if (!SAFE_METHODS.has(req.method) && !csrfMatches(req.get(CSRF_HEADER), session.csrfHash)) {
      return next(new AppError(403, 'CSRF_FAILED', 'Security check failed. Please reload the page and try again.'));
    }
    req.user = session.user;
    req.authSession = { id: session.id };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden());
    next();
  };
}

export const requireStaff = requireRole(...STAFF_ROLES);

export function isStaff(user: AuthUser): boolean {
  return STAFF_ROLES.includes(user.role);
}

/** For handlers mounted behind `authenticate`. */
export function currentUser(req: Request): AuthUser {
  if (!req.user) throw unauthorized();
  return req.user;
}
