import express from 'express';
import { createAuthRouter } from './auth/authRoutes.js';

const JSON_BODY_LIMIT = '10kb';

// Errors from body parsing (4xx) keep their status with a generic message.
// Anything else returns a generic 500 without exposing internal details.
// TODO(F1.T4): record these errors through the project logger once it exists.
function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    next(err);
    return;
  }
  const status = err.status ?? err.statusCode;
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    res.status(status).json({ error: { code: 'bad_request', message: 'The request could not be processed.' } });
    return;
  }
  res.status(500).json({ error: { code: 'internal_error', message: 'Something went wrong.' } });
}

// `tripRouter` is optional until trip routes exist. When given, it is mounted
// under /api/trips and applies the session and ownership guards (F1.T3).
export function createApp({ authService, tripRouter }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.use('/api/auth', createAuthRouter({ authService }));
  if (tripRouter) {
    app.use('/api/trips', tripRouter);
  }
  app.use((req, res) => {
    res.status(404).json({ error: { code: 'not_found', message: 'Not found.' } });
  });
  app.use(errorHandler);
  return app;
}
