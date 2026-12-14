import type { JobStatus, PaymentStatus } from "./api";

/** Formats integer paise as currency: 24900 → ₹249, 24950 → ₹249.50. */
export function formatMoney(paise: number, currency = "INR"): string {
  const digits = paise % 100 === 0 ? 0 : 2;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(paise / 100);
}

/** Whole rupees typed by a person → paise. Returns null when it is not a whole, positive-or-zero number. */
export function rupeesToPaise(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d{1,7}$/.test(trimmed)) return null;
  return Number(trimmed) * 100;
}

/** An amount typed by a person, with up to 2 decimals ("123.5") → paise. Returns null when invalid. */
export function amountToPaise(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(trimmed)) return null;
  return Math.round(Number(trimmed) * 100);
}

/** Same rule as the server: the larger of the minimum fee and the percentage of the offer. */
export function helpPlatformFee(offer: number, percent: number, minimum: number): number {
  return Math.max(minimum, Math.round((offer * percent) / 100));
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatClock(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

/** "just now", "2 min ago", "3 h ago". */
export function timeAgo(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return minutes + " min ago";
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours + " h ago";
  return formatDateTime(iso);
}

export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours && rest) return hours + " hr " + rest + " min";
  if (hours) return hours + (hours === 1 ? " hour" : " hours");
  return rest + " min";
}

export function maskPhone(phone: string): string {
  return phone.length > 6 ? phone.slice(0, 3) + " ••••• " + phone.slice(-3) : phone;
}

export const ACTIVE_JOB_STATUSES: JobStatus[] = ["assigned", "arrived", "in_progress"];
export const OPEN_JOB_STATUSES: JobStatus[] = ["pending_payment", "searching", "assigned", "arrived", "in_progress"];

export function isOpenStatus(status: JobStatus): boolean {
  return OPEN_JOB_STATUSES.includes(status);
}

export function statusLabel(status: JobStatus, kind: "booking" | "help", scheduledFor: string | null = null): string {
  switch (status) {
    case "pending_payment":
      return "Awaiting payment";
    case "searching":
      return kind === "help" ? "Alerting helpers nearby" : "Finding a helper";
    case "assigned":
      return scheduledFor && new Date(scheduledFor).getTime() > Date.now() + 60 * 60_000 ? "Helper confirmed" : "Helper on the way";
    case "arrived":
      return "Helper has arrived";
    case "in_progress":
      return "In progress";
    case "completed":
      return "Completed";
    case "cancelled":
      return "Cancelled";
    case "expired":
      return "No helper found";
  }
}

/** A tone class for the status dot. */
export function statusTone(status: JobStatus): "waiting" | "live" | "done" | "stopped" {
  if (status === "pending_payment" || status === "searching") return "waiting";
  if (status === "completed") return "done";
  if (status === "cancelled" || status === "expired") return "stopped";
  return "live";
}

export function paymentLabel(status: PaymentStatus): string {
  switch (status) {
    case "unpaid":
      return "Not paid";
    case "paid":
      return "Paid";
    case "refund_pending":
      return "Refund on its way";
    case "refunded":
      return "Refunded";
  }
}

export const SKILL_LABELS: Record<string, string> = {
  cleaning: "Cleaning",
  cooking: "Cooking",
  laundry: "Laundry",
  plumbing: "Plumbing",
  electrical: "Electrical",
  carpentry: "Carpentry & assembly",
  errands: "Errands & pick-ups",
  roadside: "Roadside help",
  odd_jobs: "Odd jobs",
};

export const HELP_CATEGORY_LABELS: Record<string, string> = {
  errand: "Errand",
  roadside: "Roadside",
  odd_job: "Odd job",
  home_visit: "Home visit",
};
