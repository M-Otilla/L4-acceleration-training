// `db` is a mysql2 pool or connection. All SQL uses placeholders.
// The ownership predicate binds both the trip ID and the authenticated user ID,
// so a lookup can only return a trip that belongs to that user (F1.R6).
export function createTripAccessRepository(db) {
  return {
    async findOwnedTrip({ tripId, userId }) {
      const [rows] = await db.execute('SELECT id FROM trips WHERE id = ? AND user_id = ?', [tripId, userId]);
      const row = rows[0];
      return row ? { id: row.id } : null;
    },
  };
}
