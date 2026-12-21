import mysql from 'mysql2/promise';

// Creates a MySQL connection pool. No connection is opened until a query runs.
// `timezone: 'Z'` makes DATETIME values read and write as UTC.
export function createPool(dbConfig) {
  return mysql.createPool({
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
    database: dbConfig.database,
    waitForConnections: true,
    connectionLimit: 10,
    timezone: 'Z',
  });
}

// Runs `work` with a single connection inside one transaction. Commits when
// `work` resolves and rolls back, then rethrows, when it rejects.
export async function withTransaction(pool, work) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}
