import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { expireJobs } from "../src/modules/jobs/service.ts";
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

const request = (overrides: Record<string, unknown> = {}) => ({
  category: "errand",
  title: "Pick up medicines from Apollo Pharmacy",
  description: "Prescription is paid for, just collect and bring it.",
  offer: 20000,
  itemBudget: 30000,
  address: ADDRESS,
  ...PLACES.koramangala,
  ...overrides,
});

describe("help nearby requests", () => {
  test("customer names the task and the price; helper keeps the whole offer", async () => {
    const { token } = await t.login("9876543210");
    const res = await t.api("POST", "/v1/help-requests", { token, body: request() });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.kind, "help");
    assert.equal(res.body.category, "errand");
    assert.deepEqual(res.body.requiredSkills, ["errands"]);
    assert.equal(res.body.durationMin, 60);
    assert.deepEqual(res.body.pricing, { subtotal: 20000, itemBudget: 30000, platformFee: 2000, total: 52000, itemCost: null, itemRefund: null });
    const row = await t.db.query("SELECT helper_payout FROM jobs WHERE id = $1", [res.body.id]);
    assert.equal(row.rows[0].helper_payout, 20000);
  });

  test("roadside and odd jobs need the matching helper skill", async () => {
    const { token } = await t.login("9876543210");
    const roadside = await t.api("POST", "/v1/help-requests", { token, body: request({ category: "roadside", title: "Flat tyre on my scooter", itemBudget: 0 }) });
    assert.deepEqual(roadside.body.requiredSkills, ["roadside"]);
    const odd = await t.api("POST", "/v1/help-requests", { token, body: request({ category: "odd_job", title: "Help carry a sofa upstairs", itemBudget: 0 }) });
    assert.deepEqual(odd.body.requiredSkills, ["odd_jobs"]);
    const bad = await t.api("POST", "/v1/help-requests", { token, body: request({ category: "taxi" }) });
    assert.equal(bad.status, 422);
  });

  test("offers below the area minimum are refused so helpers are paid fairly", async () => {
    const { token } = await t.login("9876543210");
    const res = await t.api("POST", "/v1/help-requests", { token, body: request({ offer: 4800 }) });
    assert.equal(res.status, 422);
    assert.equal(res.body.error.code, "offer_too_low");
    assert.equal(res.body.error.details.minOffer, 4900);
    assert.equal((await t.api("POST", "/v1/help-requests", { token, body: request({ offer: 49.5 }) })).status, 422);
    assert.equal((await t.api("POST", "/v1/help-requests", { token, body: request({ offer: 4900 }) })).status, 201);
  });

  test("unsafe requests are refused with a helpful message", async () => {
    const { token } = await t.login("9876543210");
    const fuel = await t.api("POST", "/v1/help-requests", { token, body: request({ title: "Bring 2 litres of petrol", description: undefined }) });
    assert.equal(fuel.status, 422);
    assert.equal(fuel.body.error.code, "fuel_errand_not_allowed");
    assert.match(fuel.body.error.message, /push or tow/);
    const alcohol = await t.api("POST", "/v1/help-requests", { token, body: request({ title: "Get beer from the wine shop" }) });
    assert.equal(alcohol.body.error.code, "prohibited_item");
    const push = await t.api("POST", "/v1/help-requests", {
      token,
      body: request({ category: "roadside", title: "Out of petrol, push my bike to the petrol pump", description: undefined, itemBudget: 0 }),
    });
    assert.equal(push.status, 201);
  });

  test("fuel errands can be enabled by configuration", async () => {
    const permissive = await startTestApp({ ALLOW_FUEL_ERRANDS: "true" });
    try {
      const { token } = await permissive.login("9876543210");
      const res = await permissive.api("POST", "/v1/help-requests", { token, body: request({ title: "Bring 2 litres of petrol" }) });
      assert.equal(res.status, 201);
    } finally {
      await permissive.close();
    }
  });

  test("raising the offer: only upwards, only before acceptance, extra amount paid before helpers see it", async () => {
    const customer = await t.login("9876543210");
    const helper = await t.makeHelper("9000000001");
    const job = await t.createHelpRequest(customer.token, { offer: 10000 });
    assert.equal(job.status, "searching");

    const lower = await t.api("POST", `/v1/jobs/${job.id}/raise-offer`, { token: customer.token, body: { offer: 10000 } });
    assert.equal(lower.status, 422);
    assert.equal(lower.body.error.code, "offer_not_higher");

    const raised = await t.api("POST", `/v1/jobs/${job.id}/raise-offer`, { token: customer.token, body: { offer: 15000 } });
    assert.equal(raised.status, 200, JSON.stringify(raised.body));
    assert.equal(raised.body.status, "pending_payment");
    assert.deepEqual(raised.body.pricing, { subtotal: 15000, itemBudget: 0, platformFee: 1500, total: 16500, itemCost: null, itemRefund: null });
    assert.deepEqual(raised.body.payment, { status: "unpaid", amountPaid: 11000, amountDue: 5500 });
    assert.equal((await t.api("GET", "/v1/helper/jobs/nearby", { token: helper.token })).body.items.length, 0);

    const paid = await t.api("POST", `/v1/jobs/${job.id}/pay`, { token: customer.token });
    assert.equal(paid.body.job.status, "searching");
    assert.deepEqual(paid.body.job.payment, { status: "paid", amountPaid: 16500, amountDue: 0 });
    const nearby = await t.api("GET", "/v1/helper/jobs/nearby", { token: helper.token });
    assert.equal(nearby.body.items[0].earnings, 15000);
    const notes = await t.db.query("SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND type = 'job_available'", [helper.userId]);
    assert.equal(notes.rows[0].n, 2);

    await t.api("POST", `/v1/jobs/${job.id}/accept`, { token: helper.token });
    const late = await t.api("POST", `/v1/jobs/${job.id}/raise-offer`, { token: customer.token, body: { offer: 20000 } });
    assert.equal(late.body.error.code, "cannot_raise_offer");
  });

  test("bookings have fixed prices and cannot take offers", async () => {
    const { token } = await t.login("9876543210");
    const booking = await t.api("POST", "/v1/bookings", {
      token,
      body: { items: [{ serviceId: "dishes", quantity: 1 }], when: "now", address: ADDRESS, ...PLACES.koramangala },
    });
    const res = await t.api("POST", `/v1/jobs/${booking.body.id}/raise-offer`, { token, body: { offer: 99999 } });
    assert.equal(res.body.error.code, "not_help_request");
  });

  test("unaccepted jobs expire; paid ones are marked for refund and the customer is told", async () => {
    const { token, userId } = await t.login("9876543210");
    const unpaid = await t.createHelpRequest(token, {}, false);
    const paid = await t.createHelpRequest(token, { title: "Collect a courier for me" });
    const fresh = await t.createHelpRequest(token, { title: "Water my plants today" });
    await t.db.query("UPDATE jobs SET expires_at = now() - interval '1 second' WHERE id = ANY($1::uuid[])", [[unpaid.id, paid.id]]);

    assert.equal(await expireJobs(t.deps), 2);
    assert.equal(await expireJobs(t.deps), 0);

    const a = await t.api("GET", `/v1/jobs/${unpaid.id}`, { token });
    assert.equal(a.body.status, "expired");
    assert.equal(a.body.payment.status, "unpaid");
    const b = await t.api("GET", `/v1/jobs/${paid.id}`, { token });
    assert.equal(b.body.status, "expired");
    assert.equal(b.body.payment.status, "refund_pending");
    assert.equal((await t.api("GET", `/v1/jobs/${fresh.id}`, { token })).body.status, "searching");

    const notes = await t.db.query("SELECT type, data FROM notifications WHERE user_id = $1", [userId]);
    assert.deepEqual(notes.rows, [{ type: "job_expired", data: { jobId: paid.id } }]);

    const pay = await t.api("POST", `/v1/jobs/${unpaid.id}/pay`, { token });
    assert.equal(pay.status, 409);
  });

  test("an expired request cannot be paid even before the sweeper runs", async () => {
    const { token } = await t.login("9876543210");
    const job = await t.createHelpRequest(token, {}, false);
    await t.db.query("UPDATE jobs SET expires_at = now() - interval '1 second' WHERE id = $1", [job.id]);
    const res = await t.api("POST", `/v1/jobs/${job.id}/pay`, { token });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "job_expired");
  });
});
