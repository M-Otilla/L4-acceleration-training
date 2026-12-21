const NOT_FOUND_BODY = { error: { code: 'not_found', message: 'Not found.' } };
const UNAUTHENTICATED_BODY = { error: { code: 'unauthenticated', message: 'Authentication required.' } };

// Positive integer IDs only, matching the BIGINT UNSIGNED trip key.
const TRIP_ID_PATTERN = /^[1-9][0-9]{0,19}$/;

// Ownership guard for trip-specific routes (F1.R6, F1.R8). Runs after requireAuth.
// The lookup is bound to both the trip ID from the URL and the authenticated
// user ID from the session. A missing trip and a trip owned by someone else
// both return 404, so the response does not reveal which case applies.
export function createRequireTripOwner({ tripAccessRepository }) {
  return async function requireTripOwner(req, res, next) {
    if (!req.auth) {
      // Guard was mounted without requireAuth in front of it. Fail closed.
      res.status(401).json(UNAUTHENTICATED_BODY);
      return;
    }

    const tripId = req.params?.tripId;
    if (typeof tripId !== 'string' || !TRIP_ID_PATTERN.test(tripId)) {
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
      res.status(404).json(NOT_FOUND_BODY);
      return;
    }

    req.trip = trip;
    next();
  };
}
