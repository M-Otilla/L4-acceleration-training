import { logger as defaultLogger } from '../logging/logger.js';

const NOT_FOUND_BODY = { error: { code: 'not_found', message: 'Not found.' } };
const UNAUTHENTICATED_BODY = { error: { code: 'unauthenticated', message: 'Authentication required.' } };

// Positive integer IDs only, matching the BIGINT UNSIGNED trip key.
const TRIP_ID_PATTERN = /^[1-9][0-9]{0,19}$/;

// Ownership guard for trip-specific routes (F1.R6, F1.R8). Runs after requireAuth.
// The lookup is bound to both the trip ID from the URL and the authenticated
// user ID from the session. A missing trip and a trip owned by someone else
// both return 404, so the response does not reveal which case applies.
// Logs only the authorization outcome, never IDs, paths, or the request body (F1.AC8).
export function createRequireTripOwner({ tripAccessRepository, logger = defaultLogger }) {
  return async function requireTripOwner(req, res, next) {
    if (!req.auth) {
      // Guard was mounted without requireAuth in front of it. Fail closed.
      logger.logEvent('trip.access', { outcome: 'unauthenticated', method: req.method, statusCode: 401 });
      res.status(401).json(UNAUTHENTICATED_BODY);
      return;
    }

    const tripId = req.params?.tripId;
    if (typeof tripId !== 'string' || !TRIP_ID_PATTERN.test(tripId)) {
      logger.logEvent('trip.access', { outcome: 'denied', method: req.method, statusCode: 404 });
      res.status(404).json(NOT_FOUND_BODY);
      return;
    }

    let trip;
    try {
      trip = await tripAccessRepository.findOwnedTrip({ tripId, userId: req.auth.userId });
    } catch (err) {
      next(err);
      return;
    }

    if (!trip) {
      logger.logEvent('trip.access', { outcome: 'denied', method: req.method, statusCode: 404 });
      res.status(404).json(NOT_FOUND_BODY);
      return;
    }

    logger.logEvent('trip.access', { outcome: 'granted', method: req.method });

    req.trip = trip;
    next();
  };
}
