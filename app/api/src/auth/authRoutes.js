import express from 'express';
import { logger as defaultLogger } from '../logging/logger.js';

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

// Auth routes log only the event name, the outcome, and the status code (F1.AC8).
// Request bodies, credentials, hashes, tokens, and emails are never passed to the logger.
export function createAuthRouter({ authService, logger = defaultLogger }) {
  const router = express.Router();

  router.post(
    '/register',
    asyncHandler(async (req, res) => {
      const result = await authService.register(req.body ?? {});
      if (!result.ok) {
        logger.logEvent('auth.register', { outcome: 'validation_failed', method: req.method, statusCode: 400 });
        res.status(400).json({ error: { code: 'validation_failed', fields: result.fields } });
        return;
      }
      logger.logEvent('auth.register', { outcome: 'created', method: req.method, statusCode: 201 });
      res.setHeader('Set-Cookie', buildSessionCookie(result.session.token, result.session.absoluteExpiresAt));
      res.status(201).json({ user: result.user });
    }),
  );

  router.post(
    '/login',
    asyncHandler(async (req, res) => {
      const result = await authService.login(req.body ?? {});
      if (!result.ok) {
        logger.logEvent('auth.login', { outcome: 'failed', method: req.method, statusCode: 401 });
        res.status(401).json({ error: { code: 'invalid_credentials', message: result.message } });
        return;
      }
      logger.logEvent('auth.login', { outcome: 'succeeded', method: req.method, statusCode: 200 });
      res.setHeader('Set-Cookie', buildSessionCookie(result.session.token, result.session.absoluteExpiresAt));
      res.status(200).json({ user: result.user });
    }),
  );

  router.post(
    '/logout',
    asyncHandler(async (req, res) => {
      await authService.logout(readSessionToken(req.headers.cookie));
      logger.logEvent('auth.logout', { outcome: 'succeeded', method: req.method, statusCode: 204 });
      res.setHeader('Set-Cookie', buildClearedSessionCookie());
      res.status(204).end();
    }),
  );

  return router;
}
