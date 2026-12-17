import type { Request, Response } from 'express';
import { clearSessionCookies, clientContext, currentUser, setSessionCookies } from '../middleware/auth';
import { validated } from '../middleware/validate';
import * as authService from '../services/auth.service';
import { createSession, revokeAllSessions, revokeSession } from '../services/session.service';
import type { AuthResponse, UserDto } from '../types/api';
import { sendOk } from '../utils/respond';
import { loginBody, registerBody } from '../validation/auth.schemas';

/** A fresh session (and CSRF token) for every sign-in; the token itself never appears in the body. */
async function startSession(req: Request, res: Response, user: UserDto, status: number) {
  const session = await createSession(user, clientContext(req));
  setSessionCookies(res, session);
  const body: AuthResponse = { user, csrfToken: session.csrfToken };
  sendOk(res, body, status);
}

export const register = validated({ body: registerBody }, async ({ body }, req, res) => {
  await startSession(req, res, await authService.register(body), 201);
});

export const login = validated({ body: loginBody }, async ({ body }, req, res) => {
  await startSession(req, res, await authService.login(body), 200);
});

export const me = validated({}, async (_input, req, res) => {
  sendOk(res, await authService.getProfile(currentUser(req).id));
});

/** Revokes this session server-side: the cookie is useless afterwards even if it was copied. */
export const logout = validated({}, async (_input, req, res) => {
  if (req.authSession) await revokeSession(req.authSession.id);
  clearSessionCookies(res);
  sendOk(res, { loggedOut: true });
});

/** "Sign out everywhere" — e.g. after a lost device or suspected hijack. */
export const logoutAll = validated({}, async (_input, req, res) => {
  const revoked = await revokeAllSessions(currentUser(req).id);
  clearSessionCookies(res);
  sendOk(res, { loggedOut: true, revokedSessions: revoked });
});
