// Begin, commit, and rollback helper over a mysql2 connection source.
// `source` is anything with a `getConnection()` method returning a mysql2
// connection (a pool in production, a fake in tests). `work` receives the
// connection and runs inside one transaction: commit when it resolves,
// rollback and rethrow when it rejects. The connection is always released.
export function createTransaction(source) {
  return {
    async run(work) {
      const connection = await source.getConnection();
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
    },
  };
}
