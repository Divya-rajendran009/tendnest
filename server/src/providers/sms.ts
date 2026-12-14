import type { Logger } from "../lib/logger.ts";

export interface SmsProvider {
  readonly name: string;
  /** True when the code is not really sent and may be shown to the developer instead. */
  readonly exposesCodes: boolean;
  sendLoginCode(phone: string, code: string): Promise<void>;
}

/**
 * Local development only: prints the code to the server log instead of sending an SMS.
 * loadConfig() refuses this provider when NODE_ENV=production.
 * Production needs a DLT-registered SMS or WhatsApp OTP provider (for example MSG91 or Gupshup).
 */
export class ConsoleSmsProvider implements SmsProvider {
  readonly name = "console";
  readonly exposesCodes = true;
  readonly #log: Logger;

  constructor(log: Logger) {
    this.#log = log;
  }

  async sendLoginCode(phone: string, code: string): Promise<void> {
    this.#log.info("login code (console SMS provider, development only)", { phone, code });
  }
}
