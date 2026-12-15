import { loadConfig } from "../config.ts";
import { runMigrations } from "./migrate.ts";
import { createPool } from "./pool.ts";

const config = loadConfig();
const db = createPool(config.databaseUrl, config.databaseCaCert);
try {
  const applied = await runMigrations(db, (msg) => console.log(msg));
  console.log(applied.length ? `Applied ${applied.length} migration(s).` : "Database is up to date.");
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
} finally {
  await db.end();
}
