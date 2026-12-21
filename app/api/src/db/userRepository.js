const EMAIL_UNIQUE_KEY = 'uq_users_email_normalized';

export class DuplicateAccountError extends Error {
  constructor() {
    super('An account already uses this normalized email');
    this.name = 'DuplicateAccountError';
  }
}

// `db` is a mysql2 pool or connection. All SQL is parameterized.
export function createUserRepository(db) {
  return {
    async findByEmail(emailNormalized) {
      const [rows] = await db.execute(
        'SELECT id, surname, password_hash FROM users WHERE email_normalized = ?',
        [emailNormalized],
      );
      const row = rows[0];
      if (!row) {
        return null;
      }
      return { id: row.id, surname: row.surname, passwordHash: row.password_hash };
    },

    async insert({ emailNormalized, surname, passwordHash, createdAt }) {
      try {
        const [result] = await db.execute(
          'INSERT INTO users (email_normalized, surname, password_hash, created_at) VALUES (?, ?, ?, ?)',
          [emailNormalized, surname, passwordHash, createdAt],
        );
        return result.insertId;
      } catch (err) {
        if (err.code === 'ER_DUP_ENTRY' && String(err.message).includes(EMAIL_UNIQUE_KEY)) {
          throw new DuplicateAccountError();
        }
        throw err;
      }
    },
  };
}
