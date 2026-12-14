// Talks to the TendNest API (server/). All money values are integer paise (₹1 = 100 paise).

// Written out in full so Next.js can inline it into the browser bundle at build time.
export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000").replace(/\/+$/, "");

export type HelperStatus = "pending" | "verified" | "suspended";

export type User = {
  id: string;
  phone: string;
  name: string | null;
  isAdmin: boolean;
  helper: { status: HelperStatus; skills: string[]; isOnline: boolean } | null;
};

export type Zone = {
  slug: string;
  name: string;
  lat: number;
  lng: number;
  radiusKm: number;
  currency: string;
  minHelpOffer: number;
};

export type AppConfig = {
  fees: { bookingCareFee: number; platformFeePercent: number; minPlatformFee: number; helperSharePercent: number };
  allowFuelErrands: boolean;
  testMode: boolean;
  zones: Zone[];
};

export type ZoneLookup = {
  available: boolean;
  zone: { id: string; slug: string; name: string; currency: string; timezone: string; minHelpOffer: number } | null;
};

export type ApiService = {
  id: string;
  name: string;
  description: string;
  category: string;
  skill: string;
  durationMin: number;
  price: number;
  currency: string;
};

export type JobStatus =
  | "pending_payment"
  | "searching"
  | "assigned"
  | "arrived"
  | "in_progress"
  | "completed"
  | "cancelled"
  | "expired";

export type PaymentStatus = "unpaid" | "paid" | "refund_pending" | "refunded";
export type HelpCategory = "errand" | "roadside" | "odd_job";

export type JobSummary = {
  id: string;
  code: string;
  kind: "booking" | "help";
  status: JobStatus;
  title: string;
  scheduledFor: string | null;
  createdAt: string;
  currency: string;
  amount: number;
  paymentStatus?: PaymentStatus;
};

export type MyReview = { rating: number; comment: string | null; createdAt: string };

type JobBase = {
  id: string;
  /** Your own rating of this job. Only GET /jobs/:id includes it; undefined elsewhere. */
  myReview?: MyReview | null;
  code: string;
  kind: "booking" | "help";
  status: JobStatus;
  title: string;
  description: string | null;
  category: string;
  requiredSkills: string[];
  items: { serviceId: string; name: string; unitPrice: number; quantity: number }[];
  scheduledFor: string | null;
  durationMin: number;
  currency: string;
  expiresAt: string | null;
  cancelReason: string | null;
  timeline: {
    createdAt: string;
    paidAt: string | null;
    assignedAt: string | null;
    arrivedAt: string | null;
    startedAt: string | null;
    completedAt: string | null;
    cancelledAt: string | null;
  };
};

export type LatLng = { lat: number; lng: number };

export type CustomerJob = JobBase & {
  address: string;
  location: LatLng;
  pricing: {
    subtotal: number;
    itemBudget: number;
    platformFee: number;
    total: number;
    itemCost: number | null;
    itemRefund: number | null;
  };
  payment: { status: PaymentStatus; amountPaid: number; amountDue: number };
  startCode: string | null;
  helper: {
    id: string;
    name: string | null;
    rating: number | null;
    ratingCount: number;
    phone: string | null;
    location: (LatLng & { updatedAt: string }) | null;
  } | null;
};

export type HelperJob = JobBase & {
  address: string | null;
  location: LatLng | null;
  earnings: {
    payout: number;
    itemBudget: number;
    itemCost: number | null;
    totalPayout: number | null;
    payoutStatus: "none" | "pending" | "paid";
  };
  customer: { name: string | null; phone: string | null };
};

export type NearbyJob = {
  id: string;
  code: string;
  kind: "booking" | "help";
  title: string;
  description: string | null;
  category: string;
  items: { name: string; quantity: number }[];
  scheduledFor: string | null;
  durationMin: number;
  distanceKm: number;
  earnings: number;
  itemBudget: number;
  currency: string;
  expiresAt: string | null;
  createdAt: string;
};

export type HelperProfile = {
  userId: string;
  status: HelperStatus;
  skills: string[];
  bio: string | null;
  isOnline: boolean;
  location: (LatLng & { updatedAt: string }) | null;
  rating: number | null;
  ratingCount: number;
  completedJobs: number;
};

export type AppNotification = {
  id: string;
  type: string;
  title: string;
  body: string;
  data: { jobId?: string } & Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
};

export type AdminHelper = {
  userId: string;
  name: string | null;
  phone: string;
  status: HelperStatus;
  skills: string[];
  bio: string | null;
  appliedAt: string;
};

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** The most useful text to show a person for any error. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === "validation_error" && Array.isArray(error.details)) {
      const first = error.details.find(
        (issue): issue is { message: string } => typeof issue === "object" && issue !== null && typeof (issue as { message?: unknown }).message === "string",
      );
      if (first) return first.message;
    }
    return error.message;
  }
  return "Something went wrong. Please try again.";
}

export type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  token?: string | null;
  signal?: AbortSignal;
};

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.token) headers.Authorization = "Bearer " + options.token;

  let response: Response;
  try {
    response = await fetch(API_URL + "/v1" + path, {
      method: options.method ?? (options.body === undefined ? "GET" : "POST"),
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
      cache: "no-store",
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError(0, "network_error", "We couldn't reach TendNest. Check your connection and try again.");
  }

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!response.ok) {
    const body = (data ?? {}) as { error?: { code?: string; message?: string; details?: unknown } };
    if (response.status === 429) {
      throw new ApiError(429, body.error?.code ?? "rate_limited", body.error?.message ?? "Too many attempts. Please wait a little and try again.");
    }
    throw new ApiError(
      response.status,
      body.error?.code ?? "http_" + response.status,
      body.error?.message ?? "Something went wrong. Please try again.",
      body.error?.details,
    );
  }
  return data as T;
}
