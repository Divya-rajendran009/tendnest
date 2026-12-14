import type { Queryable } from "../../db/pool.ts";

export const ACTIVE_STATUSES = ["assigned", "arrived", "in_progress"] as const;

export type JobRow = {
  id: string;
  code: string;
  kind: "booking" | "help";
  customer_id: string;
  helper_id: string | null;
  zone_id: string;
  status: string;
  title: string;
  description: string | null;
  category: string;
  required_skills: string[];
  address: string;
  lat: number;
  lng: number;
  scheduled_for: Date | null;
  duration_min: number;
  window_start: Date | null;
  window_end: Date | null;
  currency: string;
  subtotal: number;
  item_budget: number;
  platform_fee: number;
  total: number;
  helper_payout: number;
  amount_paid: number;
  payment_status: string;
  item_cost: number | null;
  payout_amount: number | null;
  payout_status: string;
  start_code: string;
  expires_at: Date | null;
  cancel_reason: string | null;
  created_at: Date;
  paid_at: Date | null;
  assigned_at: Date | null;
  arrived_at: Date | null;
  started_at: Date | null;
  completed_at: Date | null;
  cancelled_at: Date | null;
  customer_name: string | null;
  /** Null once the customer has deleted their account. */
  customer_phone: string | null;
  helper_name: string | null;
  helper_phone: string | null;
  helper_lat: number | null;
  helper_lng: number | null;
  helper_location_at: Date | null;
  helper_rating: number | null;
  helper_rating_count: number;
  items: { serviceId: string; name: string; unitPrice: number; quantity: number }[];
};

export async function loadJob(db: Queryable, jobId: string): Promise<JobRow | null> {
  const { rows } = await db.query<JobRow>(
    `SELECT j.id, j.code, j.kind, j.customer_id, j.helper_id, j.zone_id, j.status, j.title, j.description, j.category,
            j.required_skills, j.address, ST_Y(j.location::geometry) AS lat, ST_X(j.location::geometry) AS lng,
            j.scheduled_for, j.duration_min, j.window_start, j.window_end, j.currency,
            j.subtotal, j.item_budget, j.platform_fee, j.total, j.helper_payout, j.amount_paid, j.payment_status,
            j.item_cost, j.payout_amount, j.payout_status, j.start_code, j.expires_at, j.cancel_reason,
            j.created_at, j.paid_at, j.assigned_at, j.arrived_at, j.started_at, j.completed_at, j.cancelled_at,
            cu.name AS customer_name, cu.phone AS customer_phone,
            hu.name AS helper_name, hu.phone AS helper_phone,
            ST_Y(hp.location::geometry) AS helper_lat, ST_X(hp.location::geometry) AS helper_lng,
            hp.location_updated_at AS helper_location_at,
            (SELECT round(avg(r.rating), 2)::float8 FROM reviews r WHERE r.reviewee_id = j.helper_id) AS helper_rating,
            (SELECT count(*)::int FROM reviews r WHERE r.reviewee_id = j.helper_id) AS helper_rating_count,
            (SELECT coalesce(json_agg(json_build_object(
                      'serviceId', ji.service_id, 'name', ji.name, 'unitPrice', ji.unit_price, 'quantity', ji.quantity)
                      ORDER BY ji.name), '[]'::json)
               FROM job_items ji WHERE ji.job_id = j.id) AS items
       FROM jobs j
       JOIN users cu ON cu.id = j.customer_id
       LEFT JOIN users hu ON hu.id = j.helper_id
       LEFT JOIN helper_profiles hp ON hp.user_id = j.helper_id
      WHERE j.id = $1`,
    [jobId],
  );
  return rows[0] ?? null;
}

const iso = (value: Date | null) => (value ? value.toISOString() : null);

export type Viewer = "customer" | "helper" | "admin";

/**
 * What each party may see. Phone numbers and live location are shared only while the
 * job is active; the helper sees the customer's address only while the job is active.
 */
export function jobView(row: JobRow, viewer: Viewer) {
  const active = (ACTIVE_STATUSES as readonly string[]).includes(row.status);
  const showContact = active || viewer === "admin";

  const base = {
    id: row.id,
    code: row.code,
    kind: row.kind,
    status: row.status,
    title: row.title,
    description: row.description,
    category: row.category,
    requiredSkills: row.required_skills,
    items: row.items,
    scheduledFor: iso(row.scheduled_for),
    durationMin: row.duration_min,
    currency: row.currency,
    expiresAt: iso(row.expires_at),
    cancelReason: row.cancel_reason,
    timeline: {
      createdAt: row.created_at.toISOString(),
      paidAt: iso(row.paid_at),
      assignedAt: iso(row.assigned_at),
      arrivedAt: iso(row.arrived_at),
      startedAt: iso(row.started_at),
      completedAt: iso(row.completed_at),
      cancelledAt: iso(row.cancelled_at),
    },
  };

  if (viewer === "helper") {
    return {
      ...base,
      address: showContact ? row.address : null,
      location: showContact ? { lat: row.lat, lng: row.lng } : null,
      earnings: {
        payout: row.helper_payout,
        itemBudget: row.item_budget,
        itemCost: row.item_cost,
        totalPayout: row.payout_amount,
        payoutStatus: row.payout_status,
      },
      customer: { name: row.customer_name, phone: showContact ? row.customer_phone : null },
    };
  }

  const helper = row.helper_id
    ? {
        id: row.helper_id,
        name: row.helper_name,
        rating: row.helper_rating,
        ratingCount: row.helper_rating_count,
        phone: showContact ? row.helper_phone : null,
        location:
          showContact && row.helper_lat !== null && row.helper_lng !== null && row.helper_location_at
            ? { lat: row.helper_lat, lng: row.helper_lng, updatedAt: row.helper_location_at.toISOString() }
            : null,
      }
    : null;

  const customerView = {
    ...base,
    address: row.address,
    location: { lat: row.lat, lng: row.lng },
    pricing: {
      subtotal: row.subtotal,
      itemBudget: row.item_budget,
      platformFee: row.platform_fee,
      total: row.total,
      itemCost: row.item_cost,
      // Unused item budget goes back to the customer once the job is completed.
      itemRefund: row.item_cost === null ? null : row.item_budget - row.item_cost,
    },
    payment: {
      status: row.payment_status,
      amountPaid: row.amount_paid,
      amountDue: Math.max(0, row.total - row.amount_paid),
    },
    // Read this out to the helper when they arrive; they need it to start the job.
    startCode: row.status === "assigned" || row.status === "arrived" ? row.start_code : null,
    helper,
  };

  if (viewer === "admin") {
    return {
      ...customerView,
      customer: { id: row.customer_id, name: row.customer_name, phone: row.customer_phone },
      helperPayout: row.helper_payout,
      payoutAmount: row.payout_amount,
      payoutStatus: row.payout_status,
    };
  }
  return customerView;
}

export type JobSummaryRow = Pick<
  JobRow,
  "id" | "code" | "kind" | "status" | "title" | "scheduled_for" | "created_at" | "currency" | "total" | "helper_payout" | "payment_status"
>;

export function jobSummary(row: JobSummaryRow, viewer: "customer" | "helper") {
  return {
    id: row.id,
    code: row.code,
    kind: row.kind,
    status: row.status,
    title: row.title,
    scheduledFor: iso(row.scheduled_for),
    createdAt: row.created_at.toISOString(),
    currency: row.currency,
    amount: viewer === "customer" ? row.total : row.helper_payout,
    paymentStatus: viewer === "customer" ? row.payment_status : undefined,
  };
}
