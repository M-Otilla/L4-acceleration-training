import express from 'express';
import { createRequireAuth } from '../auth/requireAuth.js';
import { createRequireTripOwner } from '../auth/requireTripOwner.js';
import { logger as defaultLogger } from '../logging/logger.js';
import { TripNameInvalid, TripNameTaken, TripNotFound } from './tripService.js';

const NOT_FOUND_BODY = { error: { code: 'not_found', message: 'Not found.' } };
const TRIP_NAME_TAKEN_BODY = { error: { code: 'trip_name_taken', message: 'User already exists' } };

// Passes a rejected handler to the error handler instead of leaving it unhandled.
function asyncHandler(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

// Shared trip router, mounted at /api/trips. Feature routes (F2 to F6) are added
// to this router after the guards below, so they inherit both checks.
//
// Order matters:
// 1. requireAuth runs for every trip route, including unknown paths (F1.R6, F1.AC7).
// 2. requireTripOwner runs for every path under /:tripId before any handler,
//    so a trip-specific read or write cannot run without an ownership check (F1.R8).
//
// Handlers take the owner only from req.auth, which requireAuth sets from the
// validated session. Owner or user IDs sent by the client are never read (F2.R1, F2.R7).
// Logs record only the event name, outcome, method, and status code (F1.AC8).
export function createTripRouter({
  sessionService,
  sessions,
  tripAccessRepository,
  tripService,
  logger = defaultLogger,
}) {
  const router = express.Router();
  const requireAuth = createRequireAuth({ sessionService, sessions });
  const requireTripOwner = createRequireTripOwner({ tripAccessRepository });

  router.use(requireAuth);
  router.use('/:tripId', requireTripOwner);

  // F2.AC1, F2.AC2: create one trip for the session user. Responds with the new trip ID.
  router.post(
    '/',
    asyncHandler(async (req, res) => {
      const name = req.body?.name;
      try {
        const tripId = await tripService.createTrip({ userId: req.auth.userId, name });
        logger.logEvent('trip.create', { outcome: 'created', method: req.method, statusCode: 201 });
        res.status(201).json({ id: tripId });
      } catch (err) {
        if (err instanceof TripNameInvalid) {
          logger.logEvent('trip.create', { outcome: 'validation_failed', method: req.method, statusCode: 400 });
          res.status(400).json({ error: { code: 'validation_failed', fields: { name: err.message } } });
          return;
        }
        if (err instanceof TripNameTaken) {
          logger.logEvent('trip.create', { outcome: 'name_taken', method: req.method, statusCode: 409 });
          res.status(409).json(TRIP_NAME_TAKEN_BODY);
          return;
        }
        throw err;
      }
    }),
  );

  // F2.R4: list only the session user's trips, oldest first.
  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const trips = await tripService.listTrips({ userId: req.auth.userId });
      logger.logEvent('trip.list', { outcome: 'succeeded', method: req.method, statusCode: 200 });
      res.status(200).json({ trips });
    }),
  );

  // F2.AC6: runs only after requireTripOwner has confirmed the session user owns the trip.
  // Uses the trip ID the guard verified, not a raw path value.
  router.delete(
    '/:tripId',
    asyncHandler(async (req, res) => {
      try {
        await tripService.deleteTrip({ userId: req.auth.userId, tripId: req.trip.id });
      } catch (err) {
        if (err instanceof TripNotFound) {
          logger.logEvent('trip.delete', { outcome: 'not_found', method: req.method, statusCode: 404 });
          res.status(404).json(NOT_FOUND_BODY);
          return;
        }
        throw err;
      }
      logger.logEvent('trip.delete', { outcome: 'succeeded', method: req.method, statusCode: 204 });
      res.status(204).end();
    }),
  );

  return router;
}
