const NAME_UNIQUE_KEY = 'uq_trips_surname_name';

export class TripNameTaken extends Error {
  constructor() {
    super('A trip with this name already exists for owners with this surname');
    this.name = 'TripNameTaken';
  }
}

export class TripNotFound extends Error {
  constructor() {
    super('Trip not found');
    this.name = 'TripNotFound';
  }
}

// `db` is a mysql2 pool or connection. All SQL is parameterized. Owner IDs are
// bound from the authenticated session by the service, never from the client.
// Methods that must run inside a transaction take an optional `executor`
// (a mysql2 connection); it defaults to `db`.
export function createTripRepository(db) {
  return {
    // Returns the owner's surname as stored on the account, or null if none.
    async findOwnerSurname({ ownerId }, executor = db) {
      const [rows] = await executor.execute('SELECT surname FROM users WHERE id = ?', [ownerId]);
      const row = rows[0];
      return row ? row.surname : null;
    },

    // Inserts one trip and returns its ID. A unique-key violation on the
    // same-surname name rule becomes TripNameTaken; other errors are rethrown.
    async insert(
      { ownerId, ownerSurnameNormalized, name, nameNormalized, createdAt },
      executor = db,
    ) {
      try {
        const [result] = await executor.execute(
          'INSERT INTO trips (owner_id, owner_surname_normalized, name, name_normalized, created_at) VALUES (?, ?, ?, ?, ?)',
          [ownerId, ownerSurnameNormalized, name, nameNormalized, createdAt],
        );
        return result.insertId;
      } catch (err) {
        if (err.code === 'ER_DUP_ENTRY' && String(err.message).includes(NAME_UNIQUE_KEY)) {
          throw new TripNameTaken();
        }
        throw err;
      }
    },

    // Returns only the owner's trips, oldest first.
    async listByOwner({ ownerId }, executor = db) {
      const [rows] = await executor.execute(
        'SELECT id, name, created_at FROM trips WHERE owner_id = ? ORDER BY created_at, id',
        [ownerId],
      );
      return rows.map((row) => ({ id: row.id, name: row.name, createdAt: row.created_at }));
    },

    // Deletes the trip only when both id and owner_id match. Returns true when
    // a row was deleted. Dependent rows are removed by database cascade.
    async deleteOwned({ tripId, ownerId }, executor = db) {
      const [result] = await executor.execute('DELETE FROM trips WHERE id = ? AND owner_id = ?', [
        tripId,
        ownerId,
      ]);
      return result.affectedRows > 0;
    },
  };
}
