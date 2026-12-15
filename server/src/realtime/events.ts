import pg from "pg";
import { connectionOptions, type Queryable } from "../db/pool.ts";
import type { Logger } from "../lib/logger.ts";

export const EVENTS_CHANNEL = "tendnest_events";

export type RealtimeMessage = {
  userId: string;
  event: string;
  /** Notification id for persisted events; absent for live-only events such as helper location. */
  id?: string;
  data: unknown;
};

type Subscriber = (message: RealtimeMessage) => void;

/**
 * Queues a realtime message with Postgres NOTIFY. When called inside a transaction,
 * the message is delivered only if the transaction commits, so clients never hear
 * about changes that were rolled back. Works across any number of API instances.
 */
export async function publish(db: Queryable, message: RealtimeMessage): Promise<void> {
  await db.query("SELECT pg_notify($1, $2)", [EVENTS_CHANNEL, JSON.stringify(message)]);
}

/**
 * Listens on the Postgres channel with one dedicated connection and fans messages
 * out to the SSE connections held by this process.
 */
export class EventHub {
  readonly #databaseUrl: string;
  readonly #caCert: string | undefined;
  readonly #log: Logger;
  readonly #subscribers = new Map<string, Set<Subscriber>>();
  #client: pg.Client | null = null;
  #stopped = false;
  #retryMs = 1000;
  #retryTimer: NodeJS.Timeout | null = null;

  constructor(databaseUrl: string, log: Logger, caCert?: string) {
    this.#databaseUrl = databaseUrl;
    this.#caCert = caCert;
    this.#log = log;
  }

  get connected(): boolean {
    return this.#client !== null;
  }

  /** Connects and starts listening. Throws if the first connection fails. */
  async start(): Promise<void> {
    this.#stopped = false;
    await this.#connect();
  }

  async stop(): Promise<void> {
    this.#stopped = true;
    if (this.#retryTimer) clearTimeout(this.#retryTimer);
    const client = this.#client;
    this.#client = null;
    if (client) await client.end().catch(() => {});
  }

  subscribe(userId: string, subscriber: Subscriber): () => void {
    let set = this.#subscribers.get(userId);
    if (!set) {
      set = new Set();
      this.#subscribers.set(userId, set);
    }
    set.add(subscriber);
    return () => {
      const current = this.#subscribers.get(userId);
      if (!current) return;
      current.delete(subscriber);
      if (current.size === 0) this.#subscribers.delete(userId);
    };
  }

  async #connect(): Promise<void> {
    const client = new pg.Client(connectionOptions(this.#databaseUrl, this.#caCert));
    // Attached first: an unhandled 'error' event would crash the process.
    client.on("error", (error) => {
      this.#log.warn("realtime listener error", { error: error.message });
    });
    try {
      await client.connect();
      await client.query(`LISTEN ${EVENTS_CHANNEL}`);
    } catch (error) {
      await client.end().catch(() => {});
      throw error;
    }
    client.on("notification", (message) => {
      if (message.channel === EVENTS_CHANNEL && message.payload) this.#dispatch(message.payload);
    });
    client.on("end", () => {
      if (this.#client === client) this.#client = null;
      if (!this.#stopped) this.#scheduleReconnect();
    });
    this.#client = client;
    this.#retryMs = 1000;
  }

  #scheduleReconnect(): void {
    if (this.#retryTimer || this.#stopped) return;
    const delay = this.#retryMs;
    this.#retryMs = Math.min(this.#retryMs * 2, 30_000);
    this.#retryTimer = setTimeout(() => {
      this.#retryTimer = null;
      this.#connect().catch((error: Error) => {
        this.#log.warn("realtime listener reconnect failed", { error: error.message });
        this.#scheduleReconnect();
      });
    }, delay);
    this.#retryTimer.unref();
  }

  #dispatch(payload: string): void {
    let message: RealtimeMessage;
    try {
      message = JSON.parse(payload) as RealtimeMessage;
    } catch {
      return;
    }
    const subscribers = this.#subscribers.get(message.userId);
    if (!subscribers) return;
    for (const subscriber of subscribers) {
      try {
        subscriber(message);
      } catch (error) {
        this.#log.warn("realtime subscriber failed", { error: (error as Error).message });
      }
    }
  }
}
