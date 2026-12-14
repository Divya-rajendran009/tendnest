import type { AppDeps } from "../../context.ts";
import { withTx } from "../../db/pool.ts";
import { AppError, conflict, notFound } from "../../http/errors.ts";
import { formatMoney } from "../../lib/money.ts";

/** Jobs that still need this person: a customer waiting for help, or a helper on the way or working. */
const OPEN_STATUSES = ["pending_payment", "searching", "assigned", "arrived", "in_progress"];

/** Replaces the free-text title of a deleted customer's Help Nearby requests. */
const REMOVED_HELP_TITLE = "Help Nearby request";
const REMOVED_ADDRESS = "Address removed";

type Outcome = { ok: true } | { ok: false; error: AppError };

/**
 * Deletes an account at the owner's request (Google Play and DPDP Act).
 *
 * Erased: phone number, name, helper profile (skills, bio, location), sessions,
 * login codes, notifications, and on their own requests the address, exact location,
 * notes, cancel reasons and Help Nearby titles. Review comments by or about them are removed.
 *
 * Kept without personal details, for accounting, tax and disputes: each job's code,
 * kind, dates, amounts and payment status, the booked services, and star ratings.
 *
 * Refused while a job is still open or a helper has earnings not yet paid out,
 * so nobody is left waiting and no money is lost.
 */
export async function deleteAccount(deps: AppDeps, userId: string): Promise<void> {
  const outcome = await withTx<Outcome>(deps.db, async (tx) => {
    const { rows: users } = await tx.query<{ phone: string }>(
      "SELECT phone FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
      [userId],
    );
    const user = users[0];
    if (!user) return { ok: false, error: notFound("Account not found.") };

    // Same lock order as accepting a job (helper profile, then job), so a helper
    // can't accept a new job while their account is being deleted.
    await tx.query("SELECT 1 FROM helper_profiles WHERE user_id = $1 FOR UPDATE", [userId]);

    const { rows: open } = await tx.query<{ id: string; status: string; is_customer: boolean }>(
      `SELECT id, status, customer_id = $1 AS is_customer
         FROM jobs
        WHERE (customer_id = $1 OR helper_id = $1) AND status = ANY($2::text[])
        FOR UPDATE`,
      [userId, OPEN_STATUSES],
    );
    // An unpaid request has no helper and no money attached: it is cancelled with the account.
    const blocking = open.filter((job) => !(job.is_customer && job.status === "pending_payment"));
    if (blocking.length > 0) {
      const asHelper = blocking.some((job) => !job.is_customer);
      return {
        ok: false,
        error: conflict(
          "open_jobs",
          asHelper
            ? "You have a job in progress. Finish it or hand it back before deleting your account."
            : "You have a request that's still open. Cancel it or wait until it's finished before deleting your account.",
        ),
      };
    }

    const { rows: payouts } = await tx.query<{ amount: number; currency: string }>(
      `SELECT coalesce(sum(payout_amount), 0)::int AS amount, coalesce(max(currency), 'INR') AS currency
         FROM jobs WHERE helper_id = $1 AND payout_status = 'pending'`,
      [userId],
    );
    const owed = payouts[0];
    if (owed && owed.amount > 0) {
      return {
        ok: false,
        error: conflict(
          "payout_pending",
          `You have ${formatMoney(owed.amount, owed.currency)} in earnings waiting to be paid out. You can delete your account once it has been paid.`,
        ),
      };
    }

    await tx.query(
      `WITH cancelled AS (
         UPDATE jobs SET status = 'cancelled', cancelled_by = $1, cancelled_at = now(), updated_at = now(), expires_at = NULL
          WHERE customer_id = $1 AND status = 'pending_payment'
          RETURNING id
       )
       INSERT INTO job_events (job_id, actor_id, type, from_status, to_status, data)
       SELECT id, $1, 'cancelled', 'pending_payment', 'cancelled', '{"accountDeleted": true}'::jsonb FROM cancelled`,
      [userId],
    );

    // Helpers were alerted with the request's own words ("<title> · earn ₹150"): remove them there too.
    await tx.query(
      `UPDATE notifications n SET body = replace(n.body, j.title, $2)
         FROM jobs j
        WHERE j.customer_id = $1 AND j.kind = 'help' AND n.data->>'jobId' = j.id::text`,
      [userId, REMOVED_HELP_TITLE],
    );

    // Their own requests: keep amounts and dates, drop where they live and what they wrote.
    await tx.query(
      `UPDATE jobs j
          SET address = $2,
              location = z.center,
              description = NULL,
              cancel_reason = NULL,
              title = CASE WHEN j.kind = 'help' THEN $3 ELSE j.title END,
              updated_at = now()
         FROM zones z
        WHERE z.id = j.zone_id AND j.customer_id = $1`,
      [userId, REMOVED_ADDRESS, REMOVED_HELP_TITLE],
    );
    await tx.query(
      `UPDATE job_events SET data = data - 'reason'
        WHERE data ? 'reason' AND job_id IN (SELECT id FROM jobs WHERE customer_id = $1)`,
      [userId],
    );
    await tx.query("UPDATE reviews SET comment = NULL WHERE reviewer_id = $1 OR reviewee_id = $1", [userId]);

    await tx.query("DELETE FROM notifications WHERE user_id = $1", [userId]);
    await tx.query("DELETE FROM helper_profiles WHERE user_id = $1", [userId]);
    await tx.query("DELETE FROM sessions WHERE user_id = $1", [userId]);
    await tx.query("DELETE FROM otp_challenges WHERE phone = $1", [user.phone]);
    await tx.query(
      "UPDATE users SET phone = NULL, name = NULL, is_admin = false, deleted_at = now() WHERE id = $1",
      [userId],
    );
    return { ok: true };
  });

  if (!outcome.ok) throw outcome.error;
  deps.log.info("account deleted", { userId });
}
