import pg from "pg";

export type Db = pg.Pool;
export type DbClient = pg.PoolClient;
/** Anything that can run a query: the pool or a client inside a transaction. */
export type Queryable = Pick<pg.Pool, "query">;

/**
 * Connection settings. Managed databases sign their certificate with their own authority; pass it as
 * caCert and the connection is encrypted and the server's identity checked against it.
 */
export function connectionOptions(databaseUrl: string, caCert?: string): pg.ClientConfig {
  if (!caCert) return { connectionString: databaseUrl };
  const url = new URL(databaseUrl);
  // An sslmode in the address would override the ssl setting below.
  url.searchParams.delete("sslmode");
  return { connectionString: url.toString(), ssl: { ca: caCert, rejectUnauthorized: true } };
}

export function createPool(databaseUrl: string, caCert?: string): Db {
  const pool = new pg.Pool({
    ...connectionOptions(databaseUrl, caCert),
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  // An idle client error must not crash the process; the pool replaces the client.
  pool.on("error", (error) => {
    console.error(JSON.stringify({ level: "error", msg: "postgres pool error", error: error.message }));
  });
  return pool;
}

/** Runs fn inside a transaction. Rolls back on any error and rethrows it. */
export async function withTx<T>(db: Db, fn: (client: DbClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // The original error is more useful than a failed rollback.
    }
    throw error;
  } finally {
    client.release();
  }
}
