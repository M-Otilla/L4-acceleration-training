// `db` is a mysql2 pool or connection. All SQL is parameterized.
// Callers pass token hashes only; raw session tokens never reach this layer.
export function createSessionRepository(db) {
  return {
    async insert({ tokenHash, userId, createdAt, lastActiveAt, idleExpiresAt, absoluteExpiresAt }) {
      const [result] = await db.execute(
        `INSERT INTO sessions
           (token_hash, user_id, created_at, last_active_at, idle_expires_at, absolute_expires_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [tokenHash, userId, createdAt, lastActiveAt, idleExpiresAt, absoluteExpiresAt],
      );
      return result.insertId;
    },

    async findByTokenHash(tokenHash) {
      const [rows] = await db.execute(
        `SELECT id, user_id, token_hash, last_active_at, idle_expires_at,
                absolute_expires_at, revoked_at
           FROM sessions
          WHERE token_hash = ?`,
        [tokenHash],
      );
      const row = rows[0];
      if (!row) {
        return null;
      }
      return {
        id: row.id,
        userId: row.user_id,
        tokenHash: row.token_hash,
        lastActiveAt: row.last_active_at,
        idleExpiresAt: row.idle_expires_at,
        absoluteExpiresAt: row.absolute_expires_at,
        revokedAt: row.revoked_at,
      };
    },

    async updateActivity(id, { lastActiveAt, idleExpiresAt }) {
      await db.execute(
        'UPDATE sessions SET last_active_at = ?, idle_expires_at = ? WHERE id = ?',
        [lastActiveAt, idleExpiresAt, id],
      );
    },

    async revokeByTokenHash(tokenHash, revokedAt) {
      await db.execute(
        'UPDATE sessions SET revoked_at = COALESCE(revoked_at, ?) WHERE token_hash = ?',
        [revokedAt, tokenHash],
      );
    },
  };
}
