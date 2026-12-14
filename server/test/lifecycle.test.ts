import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { ADDRESS, PLACES, startTestApp, type TestApp } from "./helpers.ts";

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

async function setup(overrides: Record<string, unknown> = {}) {
  const customer = await t.login("9876543210");
  await t.api("PATCH", "/v1/me", { token: customer.token, body: { name: "Asha" } });
  const helper = await t.makeHelper("9000000001", { name: "Ravi" });
  const job = await t.createHelpRequest(customer.token, overrides);
  const accepted = await t.api("POST", `/v1/jobs/${job.id}/accept`, { token: helper.token });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
  return { customer, helper, job, accepted: accepted.body };
}

const post = (token: string, path: string, body?: unknown) => t.api("POST", path, { token, ...(body !== undefined ? { body } : {}) });
const get = (token: string, path: string) => t.api("GET", path, { token });

describe("a job from request to review", () => {
  test("happy path with an item budget", async () => {
    const { customer, helper, job, accepted } = await setup({ itemBudget: 30000, title: "Buy groceries from the list" });

    // Helper now sees the address and the customer's phone; never the start code or the customer's fee.
    assert.equal(accepted.status, "assigned");
    assert.equal(accepted.address, ADDRESS);
    assert.deepEqual(accepted.location, PLACES.koramangala);
    assert.deepEqual(accepted.customer, { name: "Asha", phone: "+919876543210" });
    assert.equal(accepted.startCode, undefined);
    assert.equal(accepted.pricing, undefined);
    assert.deepEqual(accepted.earnings, { payout: 15000, itemBudget: 30000, itemCost: null, totalPayout: null, payoutStatus: "none" });

    // Customer sees the helper, their phone, the start code and the helper's live location.
    await post(helper.token, "/v1/helper/location", { lat: 12.938, lng: 77.622 });
    const view = (await get(customer.token, `/v1/jobs/${job.id}`)).body;
    assert.equal(view.status, "assigned");
    assert.match(view.startCode, /^[0-9]{4}$/);
    assert.equal(view.helper.name, "Ravi");
    assert.equal(view.helper.phone, "+919000000001");
    assert.equal(view.helper.rating, null);
    assert.deepEqual({ lat: view.helper.location.lat, lng: view.helper.location.lng }, { lat: 12.938, lng: 77.622 });

    assert.equal((await post(helper.token, `/v1/jobs/${job.id}/arrived`)).body.status, "arrived");
    assert.equal((await post(helper.token, `/v1/jobs/${job.id}/arrived`)).status, 409);

    const wrongCode = view.startCode === "0000" ? "1111" : "0000";
    const wrong = await post(helper.token, `/v1/jobs/${job.id}/start`, { code: wrongCode });
    assert.equal(wrong.status, 422);
    assert.equal(wrong.body.error.code, "wrong_start_code");
    const attempts = await t.db.query("SELECT start_code_attempts FROM jobs WHERE id = $1", [job.id]);
    assert.equal(attempts.rows[0].start_code_attempts, 1);

    assert.equal((await post(helper.token, `/v1/jobs/${job.id}/complete`, { itemCost: 100 })).status, 409);
    const started = await post(helper.token, `/v1/jobs/${job.id}/start`, { code: view.startCode });
    assert.equal(started.status, 200);
    assert.equal(started.body.status, "in_progress");
    assert.equal((await get(customer.token, `/v1/jobs/${job.id}`)).body.startCode, null);

    assert.equal((await post(helper.token, `/v1/jobs/${job.id}/complete`)).body.error.code, "item_cost_required");
    assert.equal((await post(helper.token, `/v1/jobs/${job.id}/complete`, { itemCost: 30001 })).body.error.code, "item_cost_over_budget");
    const done = await post(helper.token, `/v1/jobs/${job.id}/complete`, { itemCost: 25000 });
    assert.equal(done.status, 200);
    assert.equal(done.body.status, "completed");
    assert.deepEqual(done.body.earnings, { payout: 15000, itemBudget: 30000, itemCost: 25000, totalPayout: 40000, payoutStatus: "pending" });
    // After the job, the helper no longer sees the address or phone.
    assert.equal(done.body.address, null);
    assert.equal(done.body.location, null);
    assert.equal(done.body.customer.phone, null);

    const final = (await get(customer.token, `/v1/jobs/${job.id}`)).body;
    assert.equal(final.pricing.itemCost, 25000);
    assert.equal(final.pricing.itemRefund, 5000);
    assert.equal(final.helper.phone, null);
    assert.equal(final.helper.location, null);
    for (const key of ["paidAt", "assignedAt", "arrivedAt", "startedAt", "completedAt"]) assert.ok(final.timeline[key], key);

    const types = await t.db.query("SELECT type FROM notifications WHERE user_id = $1 ORDER BY id", [customer.userId]);
    assert.deepEqual(types.rows.map((row) => row.type), ["job_assigned", "helper_arrived", "job_started", "job_completed"]);
    const events = await t.db.query("SELECT type FROM job_events WHERE job_id = $1 ORDER BY id", [job.id]);
    assert.deepEqual(events.rows.map((row) => row.type), ["created", "paid", "dispatched", "accepted", "arrived", "started", "completed"]);

    // Reviews
    assert.equal((await get(customer.token, `/v1/jobs/${job.id}`)).body.myReview, null);
    assert.equal((await post(customer.token, `/v1/jobs/${job.id}/review`, { rating: 5, comment: "Quick and careful" })).status, 201);
    assert.deepEqual(
      (({ rating, comment }) => ({ rating, comment }))((await get(customer.token, `/v1/jobs/${job.id}`)).body.myReview),
      { rating: 5, comment: "Quick and careful" },
    );
    // The helper sees only their own rating (none yet), never the customer's rating of them.
    assert.equal((await get(helper.token, `/v1/jobs/${job.id}`)).body.myReview, null);
    assert.equal((await post(customer.token, `/v1/jobs/${job.id}/review`, { rating: 4 })).body.error.code, "already_reviewed");
    assert.equal((await post(helper.token, `/v1/jobs/${job.id}/review`, { rating: 5 })).status, 201);
    const outsider = await t.login("9123456780");
    assert.equal((await post(outsider.token, `/v1/jobs/${job.id}/review`, { rating: 1 })).status, 404);
    assert.equal((await post(customer.token, `/v1/jobs/${job.id}/review`, { rating: 6 })).status, 422);

    const profile = (await get(helper.token, "/v1/helper/profile")).body;
    assert.equal(profile.rating, 5);
    assert.equal(profile.ratingCount, 1);
    assert.equal(profile.completedJobs, 1);
    assert.equal((await get(customer.token, `/v1/jobs/${job.id}`)).body.helper.rating, 5);
    const history = (await get(helper.token, "/v1/jobs?as=helper")).body.items;
    assert.equal(history.length, 1);
    assert.equal(history[0].amount, 15000);
  });

  test("a job without an item budget completes without an item cost", async () => {
    const { customer, helper, job } = await setup();
    const code = (await get(customer.token, `/v1/jobs/${job.id}`)).body.startCode;
    await post(helper.token, `/v1/jobs/${job.id}/start`, { code });
    assert.equal((await post(helper.token, `/v1/jobs/${job.id}/complete`, { itemCost: 500 })).body.error.code, "no_item_budget");
    const done = await post(helper.token, `/v1/jobs/${job.id}/complete`, {});
    assert.equal(done.body.earnings.totalPayout, 15000);
  });

  test("five wrong start codes lock the job", async () => {
    const { customer, helper, job } = await setup();
    const code = (await get(customer.token, `/v1/jobs/${job.id}`)).body.startCode;
    const wrong = code === "0000" ? "1111" : "0000";
    for (let i = 0; i < 5; i += 1) await post(helper.token, `/v1/jobs/${job.id}/start`, { code: wrong });
    const locked = await post(helper.token, `/v1/jobs/${job.id}/start`, { code });
    assert.equal(locked.status, 429);
    assert.equal(locked.body.error.code, "start_code_locked");
  });

  test("only the assigned helper can move the job forward", async () => {
    const { customer, job } = await setup();
    const other = await t.makeHelper("9000000002");
    assert.equal((await post(other.token, `/v1/jobs/${job.id}/arrived`)).status, 404);
    assert.equal((await post(customer.token, `/v1/jobs/${job.id}/arrived`)).status, 404);
    assert.equal((await post(customer.token, `/v1/jobs/${job.id}/start`, { code: "1234" })).status, 404);
    assert.equal((await get(other.token, `/v1/jobs/${job.id}`)).status, 404);
    assert.equal((await get(customer.token, "/v1/jobs/not-a-uuid")).status, 404);
    assert.equal((await get(customer.token, "/v1/jobs/00000000-0000-0000-0000-000000000000")).status, 404);
  });
});

describe("cancelling and handing back", () => {
  test("customer cancels before a helper accepts: full refund is queued", async () => {
    const customer = await t.login("9876543210");
    const job = await t.createHelpRequest(customer.token);
    const res = await post(customer.token, `/v1/jobs/${job.id}/cancel`, { reason: "Sorted it myself" });
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "cancelled");
    assert.equal(res.body.payment.status, "refund_pending");
    assert.equal(res.body.cancelReason, "Sorted it myself");
    assert.equal((await post(customer.token, `/v1/jobs/${job.id}/cancel`)).body.error.code, "cannot_cancel");
  });

  test("cancelling an unpaid request needs no refund and no body", async () => {
    const customer = await t.login("9876543210");
    const job = await t.createHelpRequest(customer.token, {}, false);
    const res = await post(customer.token, `/v1/jobs/${job.id}/cancel`);
    assert.equal(res.status, 200);
    assert.equal(res.body.payment.status, "unpaid");
  });

  test("cancelling after acceptance tells the helper; once started it needs support", async () => {
    const { customer, helper, job } = await setup();
    const res = await post(customer.token, `/v1/jobs/${job.id}/cancel`, {});
    assert.equal(res.body.status, "cancelled");
    const notes = await t.db.query("SELECT type FROM notifications WHERE user_id = $1 AND type = 'job_cancelled'", [helper.userId]);
    assert.equal(notes.rowCount, 1);
    // The helper is free again.
    const next = await t.createHelpRequest(customer.token, { title: "Another errand" });
    assert.equal((await post(helper.token, `/v1/jobs/${next.id}/accept`)).status, 200);
    const code = (await get(customer.token, `/v1/jobs/${next.id}`)).body.startCode;
    await post(helper.token, `/v1/jobs/${next.id}/start`, { code });
    const started = await post(customer.token, `/v1/jobs/${next.id}/cancel`, {});
    assert.equal(started.status, 409);
    assert.match(started.body.error.message, /already started/);
  });

  test("a helper can hand a job back before arriving; it goes to other helpers", async () => {
    const { customer, helper, job } = await setup();
    const other = await t.makeHelper("9000000002");
    const released = await post(helper.token, `/v1/jobs/${job.id}/release`);
    assert.equal(released.status, 200);
    const view = (await get(customer.token, `/v1/jobs/${job.id}`)).body;
    assert.equal(view.status, "searching");
    assert.equal(view.helper, null);
    assert.equal((await get(helper.token, `/v1/jobs/${job.id}`)).status, 404);

    const customerNotes = await t.db.query("SELECT type FROM notifications WHERE user_id = $1 ORDER BY id", [customer.userId]);
    assert.deepEqual(customerNotes.rows.map((row) => row.type), ["job_assigned", "helper_released"]);
    const otherNotes = await t.db.query("SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND type = 'job_available'", [other.userId]);
    assert.equal(otherNotes.rows[0].n, 1);
    const releasingNotes = await t.db.query("SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND type = 'job_available'", [helper.userId]);
    assert.equal(releasingNotes.rows[0].n, 1); // only the original dispatch

    assert.equal((await post(other.token, `/v1/jobs/${job.id}/accept`)).status, 200);
    await post(other.token, `/v1/jobs/${job.id}/arrived`);
    assert.equal((await post(other.token, `/v1/jobs/${job.id}/release`)).body.error.code, "cannot_release");
  });
});
