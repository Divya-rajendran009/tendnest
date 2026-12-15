import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { ConfigError, loadConfig } from "./config.ts";
import { createPool } from "./db/pool.ts";
import { createLogger } from "./lib/logger.ts";
import { expireJobs } from "./modules/jobs/service.ts";
import { DevPaymentProvider } from "./providers/payments.ts";
import { ConsoleSmsProvider } from "./providers/sms.ts";
import { EventHub } from "./realtime/events.ts";

const SWEEP_INTERVAL_MS = 30_000;

async function main() {
  const config = loadConfig();
  const log = createLogger();
  const db = createPool(config.databaseUrl, config.databaseCaCert);

  const schema = await db.query<{ jobs: string | null }>("SELECT to_regclass('public.jobs')::text AS jobs");
  if (!schema.rows[0]?.jobs) {
    log.error("database schema is missing: run `npm run migrate` (and `npm run seed` for the catalogue) first");
    await db.end();
    process.exit(1);
  }

  const events = new EventHub(config.databaseUrl, log, config.databaseCaCert);
  await events.start();

  const deps = {
    config,
    db,
    events,
    log,
    sms: new ConsoleSmsProvider(log),
    payments: new DevPaymentProvider(),
  };
  const app = createApp(deps);
  const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
    log.info("TendNest API listening", { port: info.port, env: config.nodeEnv });
  });

  const sweeper = setInterval(() => {
    expireJobs(deps)
      .then((count) => {
        if (count) log.info("expired jobs", { count });
      })
      .catch((error: Error) => log.error("job expiry sweep failed", { error: error.message }));
  }, SWEEP_INTERVAL_MS);
  sweeper.unref();

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info("shutting down", { signal });
    clearInterval(sweeper);
    app.stopTimers();
    // Open SSE streams keep the server alive; give them a moment, then exit regardless.
    const force = setTimeout(() => process.exit(0), 10_000);
    force.unref();
    server.close(async () => {
      await events.stop();
      await db.end();
      process.exit(0);
    });
    if ("closeAllConnections" in server) server.closeAllConnections();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((error: unknown) => {
  if (error instanceof ConfigError) console.error(error.message);
  else console.error(error);
  process.exit(1);
});
