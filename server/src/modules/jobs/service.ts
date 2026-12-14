import type { AppDeps, AuthUser } from "../../context.ts";
import type { DbClient, Queryable } from "../../db/pool.ts";
import { withTx } from "../../db/pool.ts";
import { AppError, conflict, forbidden, notFound, pgCode, pgConstraint, tooMany, unprocessable } from "../../http/errors.ts";
import { jobCode, numericCode } from "../../lib/crypto.ts";
import { bookingPricing, formatMoney, helpRequestPricing } from "../../lib/money.ts";
import { checkHelpRequestText } from "../../lib/policy.ts";
import { HELP_CATEGORIES, type HelpCategory } from "../../lib/skills.ts";
import { findZone } from "../catalog/service.ts";
import { eligibleHelpersForJob } from "../helpers/service.ts";
import { notifyUsers } from "../notifications/service.ts";
import { jobSummary, jobView, loadJob, type JobSummaryRow, type Viewer } from "./views.ts";

/** How long a new job waits for payment before it expires. */
const PAYMENT_WINDOW_MINUTES = 30;
const MAX_VISIT_MINUTES = 480;
const MAX_START_CODE_ATTEMPTS = 5;
const MIN_SCHEDULE_LEAD_MINUTES = 60;
const MAX_SCHEDULE_DAYS = 14;

export type BookingInput = {
  items: { serviceId: string; quantity: number }[];
  when: "now" | "scheduled";
  scheduledFor?: string | undefined;
  address: string;
  lat: number;
  lng: number;
  notes?: string | undefined;
};

export type HelpRequestInput = {
  category: HelpCategory;
  title: string;
  description?: string | undefined;
  offer: number;
  itemBudget: number;
  estimatedMinutes: number;
  address: string;
  lat: number;
  lng: number;
};

type LockedJob = {
  id: string;
  kind: "booking" | "help";
  status: string;
  customer_id: string;
  helper_id: string | null;
  scheduled_for: Date | null;
  title: string;
  currency: string;
  subtotal: number;
  item_budget: number;
  total: number;
  amount_paid: number;
  helper_payout: number;
  start_code: string;
  start_code_attempts: number;
  is_expired: boolean;
};

async function lockJob(tx: DbClient, jobId: string): Promise<LockedJob | null> {
  const { rows } = await tx.query<LockedJob>(
    `SELECT id, kind, status, customer_id, helper_id, scheduled_for, title, currency, subtotal, item_budget, total,
            amount_paid, helper_payout, start_code, start_code_attempts,
            (expires_at IS NOT NULL AND expires_at <= now()) AS is_expired
       FROM jobs WHERE id = $1 FOR UPDATE`,
    [jobId],
  );
  return rows[0] ?? null;
}

async function recordEvent(
  tx: Queryable,
  jobId: string,
  actorId: string | null,
  type: string,
  fromStatus: string | null,
  toStatus: string | null,
  data: Record<string, unknown> = {},
): Promise<void> {
  await tx.query(
    "INSERT INTO job_events (job_id, actor_id, type, from_status, to_status, data) VALUES ($1, $2, $3, $4, $5, $6::jsonb)",
    [jobId, actorId, type, fromStatus, toStatus, JSON.stringify(data)],
  );
}

async function viewFor(deps: AppDeps, jobId: string, viewer: Viewer) {
  const row = await loadJob(deps.db, jobId);
  if (!row) throw notFound("Job not found.");
  return jobView(row, viewer);
}

/** Retries once more if the random public job code happens to collide. */
async function withCodeRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      if (attempt < 3 && pgCode(error) === "23505" && pgConstraint(error) === "jobs_code_key") continue;
      throw error;
    }
  }
}

type NewJob = {
  kind: "booking" | "help";
  customerId: string;
  zoneId: string;
  title: string;
  description: string | null;
  category: string;
  requiredSkills: string[];
  address: string;
  lat: number;
  lng: number;
  scheduledFor: Date | null;
  durationMin: number;
  currency: string;
  pricing: { subtotal: number; itemBudget: number; platformFee: number; total: number; helperPayout: number };
};

async function insertJob(deps: AppDeps, tx: DbClient, job: NewJob): Promise<string> {
  const { rows } = await tx.query<{ id: string }>(
    `INSERT INTO jobs (code, kind, customer_id, zone_id, status, title, description, category, required_skills,
                       address, location, scheduled_for, duration_min, dispatch_radius_m, currency,
                       subtotal, item_budget, platform_fee, total, helper_payout, start_code, expires_at)
     VALUES ($1, $2, $3, $4, 'pending_payment', $5, $6, $7, $8,
             $9, ST_SetSRID(ST_MakePoint($11, $10), 4326)::geography, $12, $13, $14, $15,
             $16, $17, $18, $19, $20, $21, now() + make_interval(mins => $22))
     RETURNING id`,
    [
      jobCode(), job.kind, job.customerId, job.zoneId, job.title, job.description, job.category, job.requiredSkills,
      job.address, job.lat, job.lng, job.scheduledFor, job.durationMin, deps.config.dispatchRadiusM, job.currency,
      job.pricing.subtotal, job.pricing.itemBudget, job.pricing.platformFee, job.pricing.total, job.pricing.helperPayout,
      numericCode(4), PAYMENT_WINDOW_MINUTES,
    ],
  );
  const id = rows[0]?.id;
  if (!id) throw new Error("job insert returned no id");
  return id;
}

// Creating jobs ---------------------------------------------------------------

export async function createBooking(deps: AppDeps, customerId: string, input: BookingInput) {
  const { config, db } = deps;
  const zone = await findZone(db, input.lat, input.lng);
  if (!zone) throw unprocessable("outside_service_area", "We don't serve this location yet.");

  const ids = input.items.map((item) => item.serviceId);
  const { rows: services } = await db.query<{ id: string; name: string; skill: string; duration_min: number; price: number; currency: string }>(
    "SELECT id, name, skill, duration_min, price, currency FROM services WHERE active AND id = ANY($1::text[])",
    [ids],
  );
  const byId = new Map(services.map((service) => [service.id, service]));
  const missing = ids.filter((id) => !byId.has(id));
  if (missing.length) throw unprocessable("unknown_service", "Some services are not available.", { serviceIds: missing });

  let subtotal = 0;
  let durationMin = 0;
  const lines = input.items.map((item) => {
    const service = byId.get(item.serviceId)!;
    if (service.currency !== zone.currency) throw unprocessable("currency_mismatch", "This service is not priced for this area yet.");
    subtotal += service.price * item.quantity;
    durationMin += service.duration_min * item.quantity;
    return { service, quantity: item.quantity };
  });
  if (durationMin > MAX_VISIT_MINUTES) {
    throw unprocessable("visit_too_long", "A single visit can be at most 8 hours. Split it into two bookings.");
  }

  let scheduledFor: Date | null = null;
  if (input.when === "scheduled") {
    scheduledFor = new Date(input.scheduledFor ?? "");
    const lead = scheduledFor.getTime() - Date.now();
    if (Number.isNaN(lead) || lead < MIN_SCHEDULE_LEAD_MINUTES * 60_000) {
      throw unprocessable("invalid_schedule", "Pick a time at least 1 hour from now.");
    }
    if (lead > MAX_SCHEDULE_DAYS * 86_400_000) {
      throw unprocessable("invalid_schedule", "You can book up to 14 days ahead.");
    }
  }

  const names = lines.map((line) => line.service.name + (line.quantity > 1 ? " ×" + line.quantity : ""));
  let title = "Home visit: " + names.join(", ");
  if (title.length > 120) title = title.slice(0, 117) + "...";

  const jobId = await withCodeRetry(() =>
    withTx(db, async (tx) => {
      const id = await insertJob(deps, tx, {
        kind: "booking",
        customerId,
        zoneId: zone.id,
        title,
        description: input.notes?.trim() || null,
        category: "home_visit",
        requiredSkills: [...new Set(lines.map((line) => line.service.skill))].sort(),
        address: input.address,
        lat: input.lat,
        lng: input.lng,
        scheduledFor,
        durationMin,
        currency: zone.currency,
        pricing: bookingPricing(subtotal, config.bookingCareFee, config.helperSharePercent),
      });
      await tx.query(
        `INSERT INTO job_items (job_id, service_id, name, unit_price, quantity, duration_min)
         SELECT $1, s.id, s.name, s.price, q.quantity, s.duration_min
           FROM unnest($2::text[], $3::int[]) AS q(service_id, quantity)
           JOIN services s ON s.id = q.service_id`,
        [id, lines.map((line) => line.service.id), lines.map((line) => line.quantity)],
      );
      await recordEvent(tx, id, customerId, "created", null, "pending_payment");
      return id;
    }),
  );
  return viewFor(deps, jobId, "customer");
}

export async function createHelpRequest(deps: AppDeps, customerId: string, input: HelpRequestInput) {
  const { config, db } = deps;
  const zone = await findZone(db, input.lat, input.lng);
  if (!zone) throw unprocessable("outside_service_area", "We don't serve this location yet.");

  if (input.offer < zone.minHelpOffer) {
    throw unprocessable(
      "offer_too_low",
      `The minimum offer here is ${formatMoney(zone.minHelpOffer, zone.currency)}, so helpers are paid fairly.`,
      { minOffer: zone.minHelpOffer },
    );
  }
  const policy = checkHelpRequestText(`${input.title}\n${input.description ?? ""}`, { allowFuelErrands: config.allowFuelErrands });
  if (!policy.ok) throw unprocessable(policy.code, policy.message);

  const jobId = await withCodeRetry(() =>
    withTx(db, async (tx) => {
      const id = await insertJob(deps, tx, {
        kind: "help",
        customerId,
        zoneId: zone.id,
        title: input.title,
        description: input.description?.trim() || null,
        category: input.category,
        requiredSkills: [HELP_CATEGORIES[input.category]],
        address: input.address,
        lat: input.lat,
        lng: input.lng,
        scheduledFor: null,
        durationMin: input.estimatedMinutes,
        currency: zone.currency,
        pricing: helpRequestPricing(input.offer, input.itemBudget, config.platformFeePercent, config.minPlatformFee),
      });
      await recordEvent(tx, id, customerId, "created", null, "pending_payment", { offer: input.offer });
      return id;
    }),
  );
  return viewFor(deps, jobId, "customer");
}

// Payment and dispatch --------------------------------------------------------

/** Notifies every eligible nearby helper that a job is open. Runs inside the caller's transaction. */
async function dispatchJob(deps: AppDeps, tx: DbClient, job: LockedJob, excludeHelperIds: string[]): Promise<number> {
  const helperIds = await eligibleHelpersForJob(tx, job.id, deps.config.helperLocationTtlSeconds, excludeHelperIds);
  await notifyUsers(tx, helperIds, {
    type: "job_available",
    title: "New job nearby",
    body: `${job.title} · earn ${formatMoney(job.helper_payout, job.currency)}`,
    data: { jobId: job.id },
  });
  await recordEvent(tx, job.id, null, "dispatched", null, null, { helpersNotified: helperIds.length });
  return helperIds.length;
}

/**
 * Charges whatever is still due on the job. With the dev provider this succeeds at once.
 * A real gateway (Razorpay) returns checkout details instead; its webhook then calls
 * the same payment-confirmation step.
 */
export async function payForJob(deps: AppDeps, customerId: string, jobId: string) {
  const { config } = deps;
  const checkout = await withTx(deps.db, async (tx) => {
    const job = await lockJob(tx, jobId);
    if (!job || job.customer_id !== customerId) throw notFound("Job not found.");
    if (job.status !== "pending_payment") throw conflict("not_awaiting_payment", "There is nothing to pay on this job right now.");
    if (job.is_expired) throw conflict("job_expired", "This request has expired. Please create a new one.");

    const due = job.total - job.amount_paid;
    const payment = await deps.payments.startPayment({ jobId, amount: due, currency: job.currency });
    if (payment.status !== "succeeded") return payment.checkout;

    const updated = await tx.query<{ helper_payout: number }>(
      `UPDATE jobs
          SET amount_paid = amount_paid + $2, payment_status = 'paid', payment_ref = $3, paid_at = now(),
              status = 'searching', updated_at = now(),
              expires_at = coalesce(scheduled_for, now() + make_interval(mins => $4))
        WHERE id = $1 AND amount_paid + $2 = total
        RETURNING helper_payout`,
      [jobId, due, payment.reference, config.helpRequestTtlMinutes],
    );
    if (updated.rowCount !== 1) throw new Error("payment amount did not settle the job total");
    await recordEvent(tx, jobId, customerId, "paid", "pending_payment", "searching", { amount: due, reference: payment.reference });
    await dispatchJob(deps, tx, job, []);
    return null;
  });
  return { job: await viewFor(deps, jobId, "customer"), checkout };
}

/** Customer raises the offer on an open help request when nobody has accepted yet. */
export async function raiseOffer(deps: AppDeps, customerId: string, jobId: string, newOffer: number) {
  const { config } = deps;
  await withTx(deps.db, async (tx) => {
    const job = await lockJob(tx, jobId);
    if (!job || job.customer_id !== customerId) throw notFound("Job not found.");
    if (job.kind !== "help") throw conflict("not_help_request", "Only open help requests take offers.");
    if (job.status !== "pending_payment" && job.status !== "searching") {
      throw conflict("cannot_raise_offer", "You can only raise the offer before a helper accepts.");
    }
    if (job.is_expired) throw conflict("job_expired", "This request has expired. Please create a new one.");
    if (newOffer <= job.subtotal) {
      throw unprocessable("offer_not_higher", `The new offer must be more than ${formatMoney(job.subtotal, job.currency)}.`);
    }
    const pricing = helpRequestPricing(newOffer, job.item_budget, config.platformFeePercent, config.minPlatformFee);
    // The extra amount must be paid before helpers see the job again.
    await tx.query(
      `UPDATE jobs
          SET subtotal = $2, platform_fee = $3, total = $4, helper_payout = $5,
              status = 'pending_payment', payment_status = 'unpaid', updated_at = now()
        WHERE id = $1`,
      [jobId, pricing.subtotal, pricing.platformFee, pricing.total, pricing.helperPayout],
    );
    await recordEvent(tx, jobId, customerId, "offer_raised", job.status, "pending_payment", { from: job.subtotal, to: newOffer });
  });
  return viewFor(deps, jobId, "customer");
}

// Helper actions --------------------------------------------------------------

export async function acceptJob(deps: AppDeps, helperId: string, jobId: string) {
  const { config } = deps;
  try {
    await withTx(deps.db, async (tx) => {
      // Locking the helper row serialises this helper's accepts.
      const { rows } = await tx.query<{ status: string; is_online: boolean; fresh: boolean }>(
        `SELECT status, is_online,
                coalesce(location_updated_at > now() - make_interval(secs => $2), false) AS fresh
           FROM helper_profiles WHERE user_id = $1 FOR UPDATE`,
        [helperId, config.helperLocationTtlSeconds],
      );
      const helper = rows[0];
      if (!helper) throw notFound("Apply as a helper first.");
      if (helper.status !== "verified") throw forbidden("helper_not_verified", "Your helper profile is not verified yet.");
      if (!helper.is_online || !helper.fresh) throw conflict("not_online", "Go online and share your location to accept jobs.");

      // Locking the job row means only one helper can win it.
      const job = await lockJob(tx, jobId);
      if (!job) throw notFound("Job not found.");
      if (job.customer_id === helperId) throw conflict("own_job", "You can't accept your own request.");
      if (job.status !== "searching" || job.is_expired) {
        throw conflict("job_unavailable", "This job was taken by someone else or is no longer available.");
      }

      const fit = await tx.query<{ skilled: boolean; near: boolean }>(
        `SELECT j.required_skills <@ h.skills AS skilled,
                ST_DWithin(j.location, h.location, j.dispatch_radius_m) AS near
           FROM jobs j, helper_profiles h WHERE j.id = $1 AND h.user_id = $2`,
        [jobId, helperId],
      );
      if (!fit.rows[0]?.skilled) throw forbidden("missing_skill", "This job needs a skill that isn't on your verified profile.");
      if (!fit.rows[0]?.near) throw conflict("too_far", "You are too far away from this job.");

      if (!job.scheduled_for) {
        const busy = await tx.query(
          `SELECT 1 FROM jobs
            WHERE helper_id = $1
              AND (status IN ('arrived', 'in_progress') OR (status = 'assigned' AND scheduled_for IS NULL))
            LIMIT 1`,
          [helperId],
        );
        if (busy.rowCount) throw conflict("helper_busy", "Finish your current job before accepting another one.");
      }

      // The exclusion constraint rejects overlapping time windows for the same helper.
      await tx.query(
        `UPDATE jobs
            SET status = 'assigned', helper_id = $2, assigned_at = now(), updated_at = now(), expires_at = NULL,
                window_start = coalesce(scheduled_for, now()),
                window_end = coalesce(scheduled_for, now())
                             + make_interval(mins => duration_min + CASE WHEN scheduled_for IS NULL THEN $3::int ELSE 0 END)
          WHERE id = $1`,
        [jobId, helperId, config.instantTravelBufferMinutes],
      );
      await recordEvent(tx, jobId, helperId, "accepted", "searching", "assigned");
      await notifyUsers(tx, [job.customer_id], {
        type: "job_assigned",
        title: "A helper is on the way",
        body: `Your request "${job.title}" was accepted. Keep your start code ready.`,
        data: { jobId },
      });
    });
  } catch (error) {
    if (pgCode(error) === "23P01") throw conflict("schedule_conflict", "You already have a job at that time.");
    throw error;
  }
  return viewFor(deps, jobId, "helper");
}

/** Helper hands a job back before arriving. It goes back to nearby helpers. */
export async function releaseJob(deps: AppDeps, helperId: string, jobId: string) {
  const { config } = deps;
  await withTx(deps.db, async (tx) => {
    const job = await lockJob(tx, jobId);
    if (!job || job.helper_id !== helperId) throw notFound("Job not found.");
    if (job.status !== "assigned") throw conflict("cannot_release", "You can only hand back a job before you arrive.");
    await tx.query(
      `UPDATE jobs
          SET status = 'searching', helper_id = NULL, window_start = NULL, window_end = NULL, assigned_at = NULL,
              updated_at = now(), expires_at = coalesce(scheduled_for, now() + make_interval(mins => $2))
        WHERE id = $1`,
      [jobId, config.helpRequestTtlMinutes],
    );
    await recordEvent(tx, jobId, helperId, "released", "assigned", "searching");
    await notifyUsers(tx, [job.customer_id], {
      type: "helper_released",
      title: "Finding you another helper",
      body: `Your helper couldn't make it for "${job.title}". We're asking other helpers nearby.`,
      data: { jobId },
    });
    await dispatchJob(deps, tx, job, [helperId]);
  });
  return { ok: true };
}

export async function markArrived(deps: AppDeps, helperId: string, jobId: string) {
  await withTx(deps.db, async (tx) => {
    const job = await lockJob(tx, jobId);
    if (!job || job.helper_id !== helperId) throw notFound("Job not found.");
    if (job.status !== "assigned") throw conflict("invalid_status", "You can mark arrival only on an accepted job.");
    await tx.query("UPDATE jobs SET status = 'arrived', arrived_at = now(), updated_at = now() WHERE id = $1", [jobId]);
    await recordEvent(tx, jobId, helperId, "arrived", "assigned", "arrived");
    await notifyUsers(tx, [job.customer_id], {
      type: "helper_arrived",
      title: "Your helper has arrived",
      body: "Share your 4-digit start code with them to begin.",
      data: { jobId },
    });
  });
  return viewFor(deps, jobId, "helper");
}

/** The customer's start code proves the helper is really with the customer. */
export async function startJob(deps: AppDeps, helperId: string, jobId: string, code: string) {
  // Wrong attempts must be saved, so this returns errors from the transaction and throws after commit.
  const failure = await withTx<AppError | null>(deps.db, async (tx) => {
    const job = await lockJob(tx, jobId);
    if (!job || job.helper_id !== helperId) throw notFound("Job not found.");
    if (job.status !== "assigned" && job.status !== "arrived") throw conflict("invalid_status", "This job can't be started now.");
    if (job.start_code_attempts >= MAX_START_CODE_ATTEMPTS) {
      return tooMany("start_code_locked", "Too many wrong codes. Ask the customer to contact support.");
    }
    if (code !== job.start_code) {
      await tx.query("UPDATE jobs SET start_code_attempts = start_code_attempts + 1 WHERE id = $1", [jobId]);
      return unprocessable("wrong_start_code", "That code is not right. Ask the customer for the 4-digit code in their app.");
    }
    await tx.query(
      `UPDATE jobs SET status = 'in_progress', started_at = now(), arrived_at = coalesce(arrived_at, now()), updated_at = now()
        WHERE id = $1`,
      [jobId],
    );
    await recordEvent(tx, jobId, helperId, "started", job.status, "in_progress");
    await notifyUsers(tx, [job.customer_id], {
      type: "job_started",
      title: "Your job has started",
      body: `"${job.title}" is under way.`,
      data: { jobId },
    });
    return null;
  });
  if (failure) throw failure;
  return viewFor(deps, jobId, "helper");
}

export async function completeJob(deps: AppDeps, helperId: string, jobId: string, itemCost: number | undefined) {
  await withTx(deps.db, async (tx) => {
    const job = await lockJob(tx, jobId);
    if (!job || job.helper_id !== helperId) throw notFound("Job not found.");
    if (job.status !== "in_progress") throw conflict("invalid_status", "Start the job with the customer's code before completing it.");

    let cost: number | null = null;
    if (job.item_budget > 0) {
      if (itemCost === undefined) {
        throw unprocessable("item_cost_required", `Enter how much you spent on items (up to ${formatMoney(job.item_budget, job.currency)}).`);
      }
      if (itemCost > job.item_budget) {
        throw unprocessable("item_cost_over_budget", `Item cost can't be more than the budget of ${formatMoney(job.item_budget, job.currency)}.`);
      }
      cost = itemCost;
    } else if (itemCost) {
      throw unprocessable("no_item_budget", "This job has no item budget.");
    }

    await tx.query(
      `UPDATE jobs
          SET status = 'completed', completed_at = now(), updated_at = now(),
              item_cost = $2, payout_amount = helper_payout + coalesce($2, 0), payout_status = 'pending'
        WHERE id = $1`,
      [jobId, cost],
    );
    await recordEvent(tx, jobId, helperId, "completed", "in_progress", "completed", { itemCost: cost });
    await notifyUsers(tx, [job.customer_id], {
      type: "job_completed",
      title: "All done!",
      body: `"${job.title}" is complete. Please rate your helper.`,
      data: { jobId },
    });
  });
  return viewFor(deps, jobId, "helper");
}

// Customer actions ------------------------------------------------------------

export async function cancelJob(deps: AppDeps, customerId: string, jobId: string, reason: string | undefined) {
  await withTx(deps.db, async (tx) => {
    const job = await lockJob(tx, jobId);
    if (!job || job.customer_id !== customerId) throw notFound("Job not found.");
    if (!["pending_payment", "searching", "assigned", "arrived"].includes(job.status)) {
      throw conflict(
        "cannot_cancel",
        job.status === "in_progress"
          ? "The job has already started. Contact support if something is wrong."
          : "This job can no longer be cancelled.",
      );
    }
    await tx.query(
      `UPDATE jobs
          SET status = 'cancelled', cancelled_at = now(), cancelled_by = $2, cancel_reason = $3, updated_at = now(),
              payment_status = CASE WHEN amount_paid > 0 THEN 'refund_pending' ELSE payment_status END
        WHERE id = $1`,
      [jobId, customerId, reason ?? null],
    );
    await recordEvent(tx, jobId, customerId, "cancelled", job.status, "cancelled", { reason: reason ?? null });
    if (job.helper_id) {
      await notifyUsers(tx, [job.helper_id], {
        type: "job_cancelled",
        title: "Job cancelled",
        body: `The customer cancelled "${job.title}".`,
        data: { jobId },
      });
    }
  });
  return viewFor(deps, jobId, "customer");
}

export async function reviewJob(deps: AppDeps, userId: string, jobId: string, input: { rating: number; comment?: string | undefined }) {
  const { rows } = await deps.db.query<{ customer_id: string; helper_id: string | null; status: string }>(
    "SELECT customer_id, helper_id, status FROM jobs WHERE id = $1",
    [jobId],
  );
  const job = rows[0];
  if (!job || (job.customer_id !== userId && job.helper_id !== userId)) throw notFound("Job not found.");
  if (job.status !== "completed" || !job.helper_id) throw conflict("not_completed", "You can rate a job once it is completed.");
  const revieweeId = job.customer_id === userId ? job.helper_id : job.customer_id;
  try {
    await deps.db.query(
      "INSERT INTO reviews (job_id, reviewer_id, reviewee_id, rating, comment) VALUES ($1, $2, $3, $4, $5)",
      [jobId, userId, revieweeId, input.rating, input.comment?.trim() || null],
    );
  } catch (error) {
    if (pgCode(error) === "23505") throw conflict("already_reviewed", "You have already rated this job.");
    throw error;
  }
  return { ok: true };
}

// Reading ---------------------------------------------------------------------

export async function getJobForUser(deps: AppDeps, user: AuthUser, jobId: string) {
  const row = await loadJob(deps.db, jobId);
  if (!row) throw notFound("Job not found.");
  const view =
    row.customer_id === user.id
      ? jobView(row, user.isAdmin ? "admin" : "customer")
      : row.helper_id === user.id
        ? jobView(row, user.isAdmin ? "admin" : "helper")
        : user.isAdmin
          ? jobView(row, "admin")
          : null;
  if (!view) throw notFound("Job not found.");
  // The reader's own rating only, so the app can say "you rated this" instead of asking again.
  // The other person's rating of them is never included.
  let myReview: { rating: number; comment: string | null; createdAt: string } | null = null;
  if (row.status === "completed" && (row.customer_id === user.id || row.helper_id === user.id)) {
    const { rows } = await deps.db.query<{ rating: number; comment: string | null; created_at: Date }>(
      "SELECT rating, comment, created_at FROM reviews WHERE job_id = $1 AND reviewer_id = $2",
      [row.id, user.id],
    );
    const review = rows[0];
    if (review) myReview = { rating: review.rating, comment: review.comment, createdAt: review.created_at.toISOString() };
  }
  return { ...view, myReview };
}

export async function listJobs(deps: AppDeps, userId: string, as: "customer" | "helper") {
  const column = as === "customer" ? "customer_id" : "helper_id";
  const { rows } = await deps.db.query<JobSummaryRow>(
    `SELECT id, code, kind, status, title, scheduled_for, created_at, currency, total, helper_payout, payment_status
       FROM jobs WHERE ${column} = $1 ORDER BY created_at DESC LIMIT 50`,
    [userId],
  );
  return { items: rows.map((row) => jobSummary(row, as)) };
}

// Background ------------------------------------------------------------------

/**
 * Expires jobs that were never paid or never accepted in time, and marks paid ones for refund.
 * Safe to run from several processes at once (SKIP LOCKED).
 */
export async function expireJobs(deps: AppDeps): Promise<number> {
  return withTx(deps.db, async (tx) => {
    const { rows } = await tx.query<{ id: string; customer_id: string; title: string; from_status: string; amount_paid: number }>(
      `WITH due AS (
         SELECT id, status FROM jobs
          WHERE status IN ('pending_payment', 'searching') AND expires_at <= now()
          ORDER BY expires_at
          LIMIT 200
          FOR UPDATE SKIP LOCKED
       )
       UPDATE jobs j
          SET status = 'expired', updated_at = now(),
              payment_status = CASE WHEN j.amount_paid > 0 THEN 'refund_pending' ELSE j.payment_status END
         FROM due
        WHERE j.id = due.id
       RETURNING j.id, j.customer_id, j.title, due.status AS from_status, j.amount_paid`,
    );
    for (const job of rows) {
      await recordEvent(tx, job.id, null, "expired", job.from_status, "expired");
      if (job.amount_paid > 0) {
        await notifyUsers(tx, [job.customer_id], {
          type: "job_expired",
          title: "No helper was free",
          body: `Nobody accepted "${job.title}" in time. Your payment will be refunded.`,
          data: { jobId: job.id },
        });
      }
    }
    return rows.length;
  });
}
