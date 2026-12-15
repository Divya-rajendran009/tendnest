import { loadConfig } from "../config.ts";
import { createPool } from "./pool.ts";
import { seedCatalog, seedDevZones } from "./seed.ts";

const config = loadConfig();
const db = createPool(config.databaseUrl, config.databaseCaCert);
try {
  await seedCatalog(db);
  console.log("Service catalogue is up to date.");
  if (!config.isProduction) {
    await seedDevZones(db);
    console.log("Example zones added (development only).");
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
} finally {
  await db.end();
}
