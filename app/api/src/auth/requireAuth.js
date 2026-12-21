import { readSessionToken } from './authRoutes.js';

const UNAUTHENTICATED_BODY = { error: { code: 'unauthenticated', message: 'Authentication required.' } };

// Resolves the session cookie against server-side session state (F1.R5, F1.R9).
// On success, sets `req.auth = { userId, sessionId }`. Identity comes only from
// the validated session; any user ID sent by the client is ignored (F1.R6).
// Missing, unknown, revoked, or expired sessions get 401 and the chain stops.
export function createRequireAuth({ sessionService, sessions }) {
  return async function requireAuth(req, res, next) {
    let identity;
    try {
      identity = await sessionService.authenticate(sessions, readSessionToken(req.headers.cookie));
    } catch (err) {
      next(err);
      return;
    }

    if (!identity) {
      res.status(401).json(UNAUTHENTICATED_BODY);
      return;
    }

    req.auth = { userId: identity.userId, sessionId: identity.sessionId };
    next();
  };
}
