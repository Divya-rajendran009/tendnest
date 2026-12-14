import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { PLACES, startTestApp, type TestApp } from "./helpers.ts";

let t: TestApp;
before(async () => {
  t = await startTestApp();
});
after(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
});

const post = (token: string, path: string, body?: unknown) => t.api("POST", path, { token, ...(body !== undefined ? { body } : {}) });
const get = (token: string, path: string) => t.api("GET", path, { token });
const deleteAccount = (token: string) => post(token, "/v1/me/delete", { confirm: true });

/** A Help Nearby job taken from request to completion and reviewed by both sides. */
async function completedJob() {
  const customer = await t.login("9876543210");
  await t.api("PATCH", "/v1/me", { token: customer.token, body: { name: "Asha" } });
  const helper = await t.makeHelper("9000000001", { name: "Ravi" });
  const job = await t.createHelpRequest(customer.token, {
    title: "Collect my prescription from Apollo",
    description: "Ask for Asha at the counter",
  });
  assert.equal((await post(helper.token, `/v1/jobs/${job.id}/accept`)).status, 200);
  const code = (await get(customer.token, `/v1/jobs/${job.id}`)).body.startCode;
  assert.equal((await post(helper.token, `/v1/jobs/${job.id}/start`, { code })).status, 200);
  assert.equal((await post(helper.token, `/v1/jobs/${job.id}/complete`, {})).status, 200);
  assert.equal((await post(customer.token, `/v1/jobs/${job.id}/review`, { rating: 5, comment: "Lovely, thanks Ravi" })).status, 201);
  assert.equal((await post(helper.token, `/v1/jobs/${job.id}/review`, { rating: 4, comment: "Asha was waiting at the gate" })).status, 201);
  return { customer, helper, job };
}

describe("deleting an account", () => {
  test("needs a login and an explicit confirmation", async () => {
    assert.equal((await t.api("POST", "/v1/me/delete", { body: { confirm: true } })).status, 401);
    const user = await t.login("9876543210");
    assert.equal((await post(user.token, "/v1/me/delete", {})).status, 422);
    assert.equal((await post(user.token, "/v1/me/delete", { confirm: "yes" })).status, 422);
    assert.equal((await get(user.token, "/v1/me")).status, 200, "nothing was deleted");
  });

  test("a customer's personal details are erased and the job's money record is kept", async () => {
    const { customer, helper, job } = await completedJob();
    const money = await t.db.query("SELECT total, amount_paid, payment_status, helper_payout, code FROM jobs WHERE id = $1", [job.id]);

    const deleted = await deleteAccount(customer.token);
    assert.equal(deleted.status, 200, JSON.stringify(deleted.body));
    assert.deepEqual(deleted.body, { ok: true });

    // Logged out everywhere.
    assert.equal((await get(customer.token, "/v1/me")).status, 401);
    assert.equal((await deleteAccount(customer.token)).status, 401);

    const user = (await t.db.query("SELECT phone, name, is_admin, deleted_at FROM users WHERE id = $1", [customer.userId])).rows[0];
    assert.equal(user.phone, null);
    assert.equal(user.name, null);
    assert.ok(user.deleted_at);
    for (const table of ["sessions", "notifications"]) {
      const left = await t.db.query(`SELECT count(*)::int AS n FROM ${table} WHERE user_id = $1`, [customer.userId]);
      assert.equal(left.rows[0].n, 0, table);
    }
    assert.equal((await t.db.query("SELECT count(*)::int AS n FROM otp_challenges WHERE phone = '+919876543210'")).rows[0].n, 0);

    // The job keeps its code, amounts and payment status, but not where they live or what they wrote.
    const row = (
      await t.db.query(
        `SELECT j.code, j.title, j.description, j.address, j.total, j.amount_paid, j.payment_status, j.helper_payout,
                ST_DWithin(j.location, z.center, 1) AS at_zone_centre
           FROM jobs j JOIN zones z ON z.id = j.zone_id WHERE j.id = $1`,
        [job.id],
      )
    ).rows[0];
    assert.equal(row.title, "Help Nearby request");
    assert.equal(row.description, null);
    assert.equal(row.address, "Address removed");
    assert.equal(row.at_zone_centre, true);
    assert.deepEqual(
      { code: row.code, total: row.total, amount_paid: row.amount_paid, payment_status: row.payment_status, helper_payout: row.helper_payout },
      money.rows[0],
    );

    // Star ratings stay (they're part of the helper's record); written comments go.
    const reviews = await t.db.query("SELECT rating, comment FROM reviews WHERE job_id = $1 ORDER BY rating DESC", [job.id]);
    assert.deepEqual(reviews.rows, [
      { rating: 5, comment: null },
      { rating: 4, comment: null },
    ]);

    // The helper's job history and alerts no longer carry the customer's words or details.
    const helperView = (await get(helper.token, `/v1/jobs/${job.id}`)).body;
    assert.equal(helperView.title, "Help Nearby request");
    assert.equal(helperView.customer.name, null);
    assert.equal(helperView.customer.phone, null);
    const alert = await t.db.query("SELECT body FROM notifications WHERE user_id = $1 AND type = 'job_available'", [helper.userId]);
    assert.equal(alert.rows.length, 1);
    assert.doesNotMatch(alert.rows[0].body, /prescription|Apollo/);
    assert.match(alert.rows[0].body, /^Help Nearby request · earn/);

    // The phone number is free again: logging in with it starts a brand-new, empty account.
    const again = await t.login("9876543210");
    assert.notEqual(again.userId, customer.userId);
    assert.equal((await get(again.token, "/v1/jobs")).body.items.length, 0);
  });

  test("an unpaid request is cancelled with the account", async () => {
    const customer = await t.login("9876543210");
    const draft = await t.createHelpRequest(customer.token, {}, false);
    assert.equal(draft.status, "pending_payment");

    assert.equal((await deleteAccount(customer.token)).status, 200);
    const job = (await t.db.query("SELECT status, cancelled_by FROM jobs WHERE id = $1", [draft.id])).rows[0];
    assert.deepEqual(job, { status: "cancelled", cancelled_by: customer.userId });
    const events = await t.db.query("SELECT type, data FROM job_events WHERE job_id = $1 ORDER BY id", [draft.id]);
    assert.deepEqual(events.rows.at(-1), { type: "cancelled", data: { accountDeleted: true } });
  });

  test("a customer with an open, paid request must cancel it first", async () => {
    const customer = await t.login("9876543210");
    const job = await t.createHelpRequest(customer.token);
    assert.equal(job.status, "searching");

    const refused = await deleteAccount(customer.token);
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error.code, "open_jobs");
    assert.equal((await get(customer.token, "/v1/me")).status, 200, "still logged in");

    assert.equal((await post(customer.token, `/v1/jobs/${job.id}/cancel`, {})).status, 200);
    assert.equal((await deleteAccount(customer.token)).status, 200);
  });

  test("a helper on a job must finish or hand it back first", async () => {
    const customer = await t.login("9876543210");
    const helper = await t.makeHelper("9000000001");
    const job = await t.createHelpRequest(customer.token);
    assert.equal((await post(helper.token, `/v1/jobs/${job.id}/accept`)).status, 200);

    const refused = await deleteAccount(helper.token);
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error.code, "open_jobs");
    assert.match(refused.body.error.message, /hand it back/);

    // The customer's side is blocked too while their request is being worked on.
    assert.equal((await deleteAccount(customer.token)).body.error.code, "open_jobs");
  });

  test("a helper with earnings not yet paid out keeps the account until they're paid", async () => {
    const { helper } = await completedJob();
    const refused = await deleteAccount(helper.token);
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error.code, "payout_pending");
    assert.match(refused.body.error.message, /₹150/);

    await t.db.query("UPDATE jobs SET payout_status = 'paid' WHERE helper_id = $1", [helper.userId]);
    assert.equal((await deleteAccount(helper.token)).status, 200);
  });

  test("a deleted helper's profile and location are gone and they get no more job alerts", async () => {
    const helper = await t.makeHelper("9000000001", { place: PLACES.nearby });
    assert.equal((await deleteAccount(helper.token)).status, 200);

    const profile = await t.db.query("SELECT count(*)::int AS n FROM helper_profiles WHERE user_id = $1", [helper.userId]);
    assert.equal(profile.rows[0].n, 0);

    const customer = await t.login("9876543210");
    await t.createHelpRequest(customer.token);
    const alerts = await t.db.query("SELECT count(*)::int AS n FROM notifications WHERE user_id = $1", [helper.userId]);
    assert.equal(alerts.rows[0].n, 0);
  });
});
