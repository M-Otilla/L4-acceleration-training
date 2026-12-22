import { normalizeSurname, normalizeTripName, validateTripName } from './tripNames.js';
import { TripNameTaken, TripNotFound } from './tripRepository.js';

export { TripNameTaken, TripNotFound };

// Raised when a trip name fails validation. `message` is the field message.
export class TripNameInvalid extends Error {
  constructor(message) {
    super(message);
    this.name = 'TripNameInvalid';
  }
}

// `userId` is always the authenticated user ID from the session. Callers must
// never pass an owner ID taken from the request.
export function createTripService({ tripRepository, transaction, now = () => new Date() }) {
  return {
    // Persists one trip owned by userId and returns its ID.
    async createTrip({ userId, name }) {
      const surname = await tripRepository.findOwnerSurname({ ownerId: userId });
      if (surname === null) {
        throw new Error('Owner account not found');
      }

      const validation = validateTripName(name);
      if (!validation.ok) {
        throw new TripNameInvalid(validation.message);
      }

      return tripRepository.insert({
        ownerId: userId,
        ownerSurnameNormalized: normalizeSurname(surname),
        name: validation.name,
        nameNormalized: normalizeTripName(validation.name),
        createdAt: now(),
      });
    },

    // Returns only userId's trips, oldest first.
    async listTrips({ userId }) {
      return tripRepository.listByOwner({ ownerId: userId });
    },

    // Deletes an owned trip in one transaction. Throws TripNotFound when no
    // owned trip matches; any error rolls the transaction back.
    async deleteTrip({ userId, tripId }) {
      await transaction.run(async (connection) => {
        const deleted = await tripRepository.deleteOwned({ tripId, ownerId: userId }, connection);
        if (!deleted) {
          throw new TripNotFound();
        }
      });
    },
  };
}
