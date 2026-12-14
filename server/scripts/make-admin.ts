// Usage: npm run make-admin -- +919876543210
// The person must have logged in once so their account exists.
import { loadConfig } from "../src/config.ts";
import { createPool } from "../src/db/pool.ts";
import { normalizePhone } from "../src/lib/phone.ts";

const phone = normalizePhone(process.argv[2] ?? "");
if (!phone) {
  console.error("Usage: npm run make-admin -- <phone number>");
  process.exit(1);
}
const db = createPool(loadConfig().databaseUrl);
try {
  const result = await db.query("UPDATE users SET is_admin = true WHERE phone = $1", [phone]);
  if (result.rowCount === 0) {
    console.error("No account with that number. Log in once with it, then run this again.");
    process.exitCode = 1;
  } else {
    console.log("Admin access granted.");
  }
} finally {
  await db.end();
}
