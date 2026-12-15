import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import type { AppDeps, AppEnv } from "../../context.ts";
import { requireAuth } from "../../http/auth.ts";
import { readJson, readQuery } from "../../http/validate.ts";
import type { RealtimeMessage } from "../../realtime/events.ts";
import { listNotifications, markNotificationsRead } from "./service.ts";

const idField = z.string().regex(/^[0-9]{1,18}$/, "Must be a notification id.");
const HEARTBEAT_MS = 25_000;

export function notificationRoutes(deps: AppDeps) {
  const app = new Hono<AppEnv>();
  const auth = requireAuth(deps);

  app.get("/notifications", auth, async (c) => {
    const query = readQuery(c, z.object({ after: idField.optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }));
    return c.json(await listNotifications(deps.db, c.get("user").id, query));
  });

  app.post("/notifications/read", auth, async (c) => {
    const body = await readJson(c, z.strictObject({ upToId: idField }));
    return c.json({ updated: await markNotificationsRead(deps.db, c.get("user").id, body.upToId) });
  });

  /**
   * Server-sent events: live notifications and helper location for this user.
   * Send the token in the Authorization header (use fetch streaming, not EventSource).
   * POST does the same as GET: some hosts hold back streamed GET responses but let POST through.
   * After a reconnect, fetch GET /v1/notifications?after=<last id> to catch up.
   */
  app.on(["GET", "POST"], "/events", auth, (c) => {
    const userId = c.get("user").id;
    return streamSSE(c, async (stream) => {
      const queue: RealtimeMessage[] = [];
      let wake: (() => void) | null = null;
      const unsubscribe = deps.events.subscribe(userId, (message) => {
        queue.push(message);
        wake?.();
      });
      stream.onAbort(() => {
        unsubscribe();
        wake?.();
      });

      try {
        await stream.writeSSE({ event: "ready", data: JSON.stringify({ userId }) });
        while (!stream.aborted) {
          let message = queue.shift();
          while (message && !stream.aborted) {
            await stream.writeSSE({ event: message.event, data: JSON.stringify(message.data), ...(message.id ? { id: message.id } : {}) });
            message = queue.shift();
          }
          let timer: NodeJS.Timeout | undefined;
          const timedOut = await new Promise<boolean>((resolve) => {
            wake = () => resolve(false);
            timer = setTimeout(() => resolve(true), HEARTBEAT_MS);
          });
          clearTimeout(timer);
          wake = null;
          if (timedOut && !stream.aborted) await stream.write(": keep-alive\n\n");
        }
      } finally {
        unsubscribe();
      }
    });
  });

  return app;
}
