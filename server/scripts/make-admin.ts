// Usage: npm run make-admin -- +919876543210
// The person must have logged in once so their account exists. They are logged out and log in again;
// in test mode their login codes are then shown only in the server log.
import { loadConfig } from "../src/config.ts";
import { createPool } from "../src/db/pool.ts";
import { normalizePhone } from "../src/lib/phone.ts";
import { grantAdmin } from "../src/modules/auth/service.ts";

const phone = normalizePhone(process.argv[2] ?? "");
if (!phone) {
  console.error("Usage: npm run make-admin -- <phone number>");
  process.exit(1);
}
const config = loadConfig();
const db = createPool(config.databaseUrl, config.databaseCaCert);
try {
  if (!(await grantAdmin(db, phone))) {
    console.error("No account with that number. Log in once with it, then run this again.");
    process.exitCode = 1;
  } else {
    console.log("Admin access granted. Log in again; in test mode the code is in the server log.");
  }
} finally {
  await db.end();
}
