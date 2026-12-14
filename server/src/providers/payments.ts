import { randomUUID } from "node:crypto";

export type PaymentStart =
  | { status: "succeeded"; reference: string }
  // A real gateway returns checkout details for the app; the payment is confirmed later by a webhook.
  | { status: "requires_action"; checkout: Record<string, unknown> };

export interface PaymentProvider {
  readonly name: string;
  startPayment(input: { jobId: string; amount: number; currency: string }): Promise<PaymentStart>;
}

/**
 * Local development only: every payment succeeds instantly and no money moves.
 * loadConfig() refuses this provider when NODE_ENV=production.
 */
export class DevPaymentProvider implements PaymentProvider {
  readonly name = "dev";

  async startPayment(_input: { jobId: string; amount: number; currency: string }): Promise<PaymentStart> {
    return { status: "succeeded", reference: "dev_" + randomUUID() };
  }
}
