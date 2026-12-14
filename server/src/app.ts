import { randomUUID } from "node:crypto";
import { getConnInfo } from "@hono/node-server/conninfo";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import type { AppDeps, AppEnv } from "./context.ts";
import { AppError } from "./http/errors.ts";
import { createRateLimiter, rateLimit } from "./http/rate-limit.ts";
import { adminRoutes } from "./modules/admin/routes.ts";
import { authRoutes } from "./modules/auth/routes.ts";
import { catalogRoutes } from "./modules/catalog/routes.ts";
import { helperRoutes } from "./modules/helpers/routes.ts";
import { jobRoutes } from "./modules/jobs/routes.ts";
import { notificationRoutes } from "./modules/notifications/routes.ts";

const MAX_BODY_BYTES = 64 * 1024;

function clientIp(c: Context<AppEnv>, trustProxy: boolean): string {
  if (trustProxy) {
    const forwarded = c.req.header("cf-connecting-ip") ?? c.req.header("x-forwarded-for")?.split(",")[0];
    if (forwarded?.trim()) return forwarded.trim();
  }
  try {
    return getConnInfo(c).remote.address ?? "unknown";
  } catch {
    return "unknown";
  }
}

export function createApp(deps: AppDeps) {
  const { config, log } = deps;
  const app = new Hono<AppEnv>();
  const apiLimiter = createRateLimiter(config.apiRateLimitPerMin, 60_000);
  const authLimiter = createRateLimiter(config.authRateLimitPer15Min, 15 * 60_000);

  app.use("*", async (c, next) => {
    const started = performance.now();
    const requestId = randomUUID();
    c.set("requestId", requestId);
    c.set("ip", clientIp(c, config.trustProxy));
    c.header("X-Request-Id", requestId);
    await next();
    log.info("request", {
      requestId,
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      ms: Math.round(performance.now() - started),
    });
  });
  app.use("*", secureHeaders());
  app.use(
    "*",
    cors({
      origin: config.corsOrigins,
      allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Authorization", "Content-Type"],
      exposeHeaders: ["X-Request-Id", "Retry-After"],
      maxAge: 600,
    }),
  );
  app.use(
    "*",
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) => c.json({ error: { code: "payload_too_large", message: "The request body is too large." } }, 413),
    }),
  );
  app.use("/v1/*", rateLimit(apiLimiter, "api"));
  app.use("/v1/auth/*", rateLimit(authLimiter, "auth"));

  app.get("/health", (c) => c.json({ ok: true }));
  app.get("/ready", async (c) => {
    try {
      await deps.db.query("SELECT 1");
    } catch {
      return c.json({ ok: false, database: false, realtime: deps.events.connected }, 503);
    }
    return c.json({ ok: deps.events.connected, database: true, realtime: deps.events.connected }, deps.events.connected ? 200 : 503);
  });

  app.route("/v1", authRoutes(deps));
  app.route("/v1", catalogRoutes(deps));
  app.route("/v1", helperRoutes(deps));
  app.route("/v1", jobRoutes(deps));
  app.route("/v1", notificationRoutes(deps));
  app.route("/v1", adminRoutes(deps));

  app.notFound((c) => c.json({ error: { code: "not_found", message: "Route not found." } }, 404));

  app.onError((error, c) => {
    if (error instanceof AppError) {
      return c.json({ error: { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) } }, error.status);
    }
    if (error instanceof HTTPException) {
      return c.json({ error: { code: "http_error", message: error.message || "Request failed." } }, error.status);
    }
    log.error("unhandled error", {
      requestId: c.get("requestId"),
      path: c.req.path,
      error: error.message,
      stack: config.isProduction ? undefined : error.stack,
    });
    return c.json({ error: { code: "internal_error", message: "Something went wrong. Please try again.", requestId: c.get("requestId") } }, 500);
  });

  return Object.assign(app, {
    stopTimers() {
      apiLimiter.stop();
      authLimiter.stop();
    },
  });
}
