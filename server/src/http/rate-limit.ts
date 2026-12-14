import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../context.ts";

/**
 * Fixed-window, in-memory limiter. Good for one server process; use a shared store
 * (Redis or Postgres) before running several API instances behind a load balancer.
 */
export function createRateLimiter(limit: number, windowMs: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key);
  }, windowMs);
  sweep.unref();

  return {
    take(key: string): { allowed: boolean; retryAfterSeconds: number } {
      const now = Date.now();
      const entry = hits.get(key);
      if (!entry || entry.resetAt <= now) {
        hits.set(key, { count: 1, resetAt: now + windowMs });
        return { allowed: true, retryAfterSeconds: 0 };
      }
      entry.count += 1;
      return { allowed: entry.count <= limit, retryAfterSeconds: Math.ceil((entry.resetAt - now) / 1000) };
    },
    stop() {
      clearInterval(sweep);
    },
  };
}

export type RateLimiter = ReturnType<typeof createRateLimiter>;

export function rateLimit(limiter: RateLimiter, scope: string): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const result = limiter.take(scope + ":" + c.get("ip"));
    if (!result.allowed) {
      c.header("Retry-After", String(result.retryAfterSeconds));
      return c.json({ error: { code: "rate_limited", message: "Too many requests. Please wait a moment and try again." } }, 429);
    }
    await next();
  };
}
