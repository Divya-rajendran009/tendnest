import { serve } from "@hono/node-server";
import type { AddressInfo } from "node:net";
import pg from "pg";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import type { AppDeps } from "../src/context.ts";
import { runMigrations } from "../src/db/migrate.ts";
import { createPool, type Db } from "../src/db/pool.ts";
import { seedCatalog, seedDevZones } from "../src/db/seed.ts";
import { createLogger } from "../src/lib/logger.ts";
import { DevPaymentProvider } from "../src/providers/payments.ts";
import { ConsoleSmsProvider } from "../src/providers/sms.ts";
import { EventHub } from "../src/realtime/events.ts";

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5432/tendnest_test";

// Real places in Bengaluru (all inside the seeded Bengaluru zone except mysuru).
export const PLACES = {
  koramangala: { lat: 12.9352, lng: 77.6245 },
  nearby: { lat: 12.94, lng: 77.62 }, // about 0.7 km from koramangala
  yelahanka: { lat: 13.1007, lng: 77.5963 }, // about 18 km from koramangala
  mysuru: { lat: 12.2958, lng: 76.6394 }, // outside every zone
} as const;

export const ADDRESS = "Flat 4B, 12 80 Feet Road, Koramangala";

type ApiOptions = { token?: string; body?: unknown; rawBody?: string; headers?: Record<string, string> };
export type ApiResult = { status: number; body: any; headers: Headers };

export type TestApp = Awaited<ReturnType<typeof startTestApp>>;

async function ensureTestDatabase(url: string): Promise<void> {
  const target = new URL(url);
  const name = target.pathname.slice(1);
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error("unexpected test database name: " + name);
  const admin = new URL(url);
  admin.pathname = "/postgres";
  const client = new pg.Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    const exists = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
    if (exists.rowCount === 0) await client.query(`CREATE DATABASE ${name}`);
  } finally {
    await client.end();
  }
}

export async function startTestApp(envOverrides: Record<string, string> = {}) {
  await ensureTestDatabase(TEST_DATABASE_URL);
  const config = loadConfig({
    NODE_ENV: "test",
    DATABASE_URL: TEST_DATABASE_URL,
    OTP_SECRET: "test-only-secret-0123456789-0123456789-abcdef",
    CORS_ORIGINS: "http://localhost:3000",
    AUTH_RATE_LIMIT_PER_15_MIN: "100000",
    API_RATE_LIMIT_PER_MIN: "100000",
    OTP_MAX_PER_PHONE_PER_HOUR: "100",
    ...envOverrides,
  });
  const log = createLogger({ silent: !process.env.TEST_LOGS });
  const db: Db = createPool(config.databaseUrl, config.databaseCaCert);
  await runMigrations(db);
  const events = new EventHub(config.databaseUrl, log);
  await events.start();
  const deps: AppDeps = { config, db, events, log, sms: new ConsoleSmsProvider(log), payments: new DevPaymentProvider() };
  const app = createApp(deps);

  const { server, port } = await new Promise<{ server: ReturnType<typeof serve>; port: number }>((resolve) => {
    const s = serve({ fetch: app.fetch, port: 0, hostname: "127.0.0.1" }, (info: AddressInfo) => resolve({ server: s, port: info.port }));
  });
  const baseUrl = `http://127.0.0.1:${port}`;

  async function api(method: string, path: string, options: ApiOptions = {}): Promise<ApiResult> {
    const headers: Record<string, string> = { ...options.headers };
    if (options.token) headers.authorization = "Bearer " + options.token;
    let body: string | undefined;
    if (options.rawBody !== undefined) {
      body = options.rawBody;
      headers["content-type"] ??= "application/json";
    } else if (options.body !== undefined) {
      body = JSON.stringify(options.body);
      headers["content-type"] = "application/json";
    }
    const response = await fetch(baseUrl + path, { method, headers, ...(body !== undefined ? { body } : {}) });
    const text = await response.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    return { status: response.status, body: json, headers: response.headers };
  }

  async function login(phone: string): Promise<{ token: string; userId: string }> {
    const requested = await api("POST", "/v1/auth/otp/request", { body: { phone } });
    if (requested.status !== 200) throw new Error("otp request failed: " + JSON.stringify(requested.body));
    const verified = await api("POST", "/v1/auth/otp/verify", { body: { phone, code: requested.body.devCode } });
    if (verified.status !== 200) throw new Error("otp verify failed: " + JSON.stringify(verified.body));
    return { token: verified.body.token, userId: verified.body.user.id };
  }

  async function makeAdmin(phone: string) {
    const user = await login(phone);
    await db.query("UPDATE users SET is_admin = true WHERE id = $1", [user.userId]);
    return user;
  }

  async function makeHelper(
    phone: string,
    options: { skills?: string[]; place?: { lat: number; lng: number }; verified?: boolean; online?: boolean; name?: string } = {},
  ) {
    const user = await login(phone);
    if (options.name) await api("PATCH", "/v1/me", { token: user.token, body: { name: options.name } });
    const applied = await api("POST", "/v1/helper/apply", { token: user.token, body: { skills: options.skills ?? ["errands", "roadside", "odd_jobs", "cleaning"] } });
    if (applied.status !== 201) throw new Error("apply failed: " + JSON.stringify(applied.body));
    if (options.verified !== false) {
      await db.query("UPDATE helper_profiles SET status = 'verified', verified_at = now() WHERE user_id = $1", [user.userId]);
      if (options.online !== false) {
        const place = options.place ?? PLACES.nearby;
        const presence = await api("POST", "/v1/helper/presence", { token: user.token, body: { online: true, ...place } });
        if (presence.status !== 200) throw new Error("presence failed: " + JSON.stringify(presence.body));
      }
    }
    return user;
  }

  /** Creates a help request at Koramangala; pays for it unless pay is false. */
  async function createHelpRequest(token: string, overrides: Record<string, unknown> = {}, pay = true) {
    const created = await api("POST", "/v1/help-requests", {
      token,
      body: {
        category: "errand",
        title: "Pick up a parcel from the post office",
        offer: 15000,
        address: ADDRESS,
        ...PLACES.koramangala,
        ...overrides,
      },
    });
    if (created.status !== 201) throw new Error("help request failed: " + JSON.stringify(created.body));
    if (!pay) return created.body;
    const paid = await api("POST", `/v1/jobs/${created.body.id}/pay`, { token });
    if (paid.status !== 200) throw new Error("pay failed: " + JSON.stringify(paid.body));
    return paid.body.job;
  }

  async function reset(): Promise<void> {
    await db.query(
      `TRUNCATE notifications, reviews, job_events, job_items, jobs, helper_profiles, sessions, otp_challenges, users, services, zones
       RESTART IDENTITY CASCADE`,
    );
    await seedCatalog(db);
    await seedDevZones(db);
  }

  async function close(): Promise<void> {
    app.stopTimers();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      if ("closeAllConnections" in server) server.closeAllConnections();
    });
    await events.stop();
    await db.end();
  }

  return { baseUrl, deps, db, api, login, makeAdmin, makeHelper, createHelpRequest, reset, close };
}

/** Opens the SSE stream and collects events until `until` returns true or the timeout passes. */
export async function collectEvents(
  baseUrl: string,
  token: string,
  until: (events: { event: string; data: any }[]) => boolean,
  options: { timeoutMs?: number; onReady?: () => Promise<void> } = {},
): Promise<{ event: string; data: any }[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 5000);
  const events: { event: string; data: any }[] = [];
  try {
    const response = await fetch(baseUrl + "/v1/events", { headers: { authorization: "Bearer " + token }, signal: controller.signal });
    if (response.status !== 200 || !response.body) throw new Error("SSE connect failed with " + response.status);
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    let readyHandled = false;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      let split = buffer.indexOf("\n\n");
      while (split !== -1) {
        const block = buffer.slice(0, split);
        buffer = buffer.slice(split + 2);
        split = buffer.indexOf("\n\n");
        const event = /^event: (.*)$/m.exec(block)?.[1];
        const data = block
          .split("\n")
          .filter((line) => line.startsWith("data: "))
          .map((line) => line.slice(6))
          .join("\n");
        if (!event) continue;
        events.push({ event, data: data ? JSON.parse(data) : null });
        if (event === "ready" && !readyHandled) {
          readyHandled = true;
          await options.onReady?.();
        }
      }
      if (until(events)) break;
    }
    await reader.cancel().catch(() => {});
  } catch (error) {
    if ((error as Error).name !== "AbortError") throw error;
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
  return events;
}
