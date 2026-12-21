import express from 'express';

export const SESSION_COOKIE_NAME = 'trip_session';

function sessionCookieAttributes() {
  return 'Path=/; HttpOnly; Secure; SameSite=Lax';
}

export function buildSessionCookie(token, expiresAt) {
  return `${SESSION_COOKIE_NAME}=${token}; ${sessionCookieAttributes()}; Expires=${expiresAt.toUTCString()}`;
}

export function buildClearedSessionCookie() {
  return `${SESSION_COOKIE_NAME}=; ${sessionCookieAttributes()}; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
}

// Reads the session token from the Cookie header without logging or exposing it.
export function readSessionToken(cookieHeader) {
  if (typeof cookieHeader !== 'string') {
    return null;
  }
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) {
      continue;
    }
    if (part.slice(0, separator).trim() === SESSION_COOKIE_NAME) {
      const value = part.slice(separator + 1).trim();
      return value === '' ? null : value;
    }
  }
  return null;
}

function asyncHandler(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

export function createAuthRouter({ authService }) {
  const router = express.Router();

  router.post(
    '/register',
    asyncHandler(async (req, res) => {
      const result = await authService.register(req.body ?? {});
      if (!result.ok) {
        res.status(400).json({ error: { code: 'validation_failed', fields: result.fields } });
        return;
      }
      res.setHeader('Set-Cookie', buildSessionCookie(result.session.token, result.session.absoluteExpiresAt));
      res.status(201).json({ user: result.user });
    }),
  );

  router.post(
    '/login',
    asyncHandler(async (req, res) => {
      const result = await authService.login(req.body ?? {});
      if (!result.ok) {
        res.status(401).json({ error: { code: 'invalid_credentials', message: result.message } });
        return;
      }
      res.setHeader('Set-Cookie', buildSessionCookie(result.session.token, result.session.absoluteExpiresAt));
      res.status(200).json({ user: result.user });
    }),
  );

  router.post(
    '/logout',
    asyncHandler(async (req, res) => {
      await authService.logout(readSessionToken(req.headers.cookie));
      res.setHeader('Set-Cookie', buildClearedSessionCookie());
      res.status(204).end();
    }),
  );

  return router;
}
