import type { HttpBindings } from "@hono/node-server";
import type { Config } from "./config.ts";
import type { Db } from "./db/pool.ts";
import type { Logger } from "./lib/logger.ts";
import type { PaymentProvider } from "./providers/payments.ts";
import type { SmsProvider } from "./providers/sms.ts";
import type { EventHub } from "./realtime/events.ts";

export type AuthUser = { id: string; phone: string; name: string | null; isAdmin: boolean };

export type AppEnv = {
  Bindings: HttpBindings;
  Variables: {
    requestId: string;
    ip: string;
    user: AuthUser;
    sessionTokenHash: string;
  };
};

export type AppDeps = {
  config: Config;
  db: Db;
  events: EventHub;
  sms: SmsProvider;
  payments: PaymentProvider;
  log: Logger;
};
