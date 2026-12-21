import express from 'express';
import { createRequireAuth } from '../auth/requireAuth.js';
import { createRequireTripOwner } from '../auth/requireTripOwner.js';

// Shared trip router, mounted at /api/trips. Feature routes (F2 to F6) are added
// to this router after the guards below, so they inherit both checks.
//
// Order matters:
// 1. requireAuth runs for every trip route, including unknown paths (F1.R6, F1.AC7).
// 2. requireTripOwner runs for every path under /:tripId before any handler,
//    so a trip-specific read or write cannot run without an ownership check (F1.R8).
export function createTripRouter({ sessionService, sessions, tripAccessRepository }) {
  const router = express.Router();
  const requireAuth = createRequireAuth({ sessionService, sessions });
  const requireTripOwner = createRequireTripOwner({ tripAccessRepository });

  router.use(requireAuth);
  router.use('/:tripId', requireTripOwner);

  return router;
}
