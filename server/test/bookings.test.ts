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

const visit = (overrides: Record<string, unknown> = {}) => ({
  items: [
    { serviceId: "kitchen-reset", quantity: 2 },
    { serviceId: "floors", quantity: 1 },
  ],
  when: "now",
  address: ADDRESS,
  ...PLACES.koramangala,
  ...overrides,
});

describe("catalogue and coverage", () => {
  test("lists active services with prices in paise", async () => {
    const res = await t.api("GET", "/v1/services");
    assert.equal(res.status, 200);
    assert.equal(res.body.items.length, 13);
    assert.deepEqual(res.body.items[0], {
      id: "kitchen-reset", name: "Kitchen reset", description: "Counters, stovetop and sink, all fresh again.",
      category: "Kitchen", skill: "cleaning", durationMin: 60, price: 24900, currency: "INR",
    });
    assert.deepEqual(res.body.helpCategories, ["errand", "roadside", "odd_job"]);
    await t.db.query("UPDATE services SET active = false WHERE id = 'fridge'");
    assert.equal((await t.api("GET", "/v1/services")).body.items.length, 12);
  });

  test("app config lists fee rules and only active zones", async () => {
    const res = await t.api("GET", "/v1/config");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.fees, { bookingCareFee: 2500, platformFeePercent: 10, minPlatformFee: 1000, helperSharePercent: 80 });
    assert.equal(res.body.allowFuelErrands, false);
    assert.equal(res.body.testMode, true);
    const bengaluru = res.body.zones.find((zone: { slug: string }) => zone.slug === "bengaluru");
    assert.deepEqual(bengaluru, { slug: "bengaluru", name: "Bengaluru", lat: 12.9716, lng: 77.5946, radiusKm: 25, currency: "INR", minHelpOffer: 4900 });
    await t.db.query("UPDATE zones SET active = false WHERE slug = 'bengaluru'");
    const after = await t.api("GET", "/v1/config");
    assert.equal(after.body.zones.some((zone: { slug: string }) => zone.slug === "bengaluru"), false);
  });

  test("zone lookup says where we operate", async () => {
    const inside = await t.api("GET", `/v1/zones/lookup?lat=${PLACES.koramangala.lat}&lng=${PLACES.koramangala.lng}`);
    assert.equal(inside.body.available, true);
    assert.equal(inside.body.zone.slug, "bengaluru");
    const outside = await t.api("GET", `/v1/zones/lookup?lat=${PLACES.mysuru.lat}&lng=${PLACES.mysuru.lng}`);
    assert.deepEqual(outside.body, { available: false, zone: null });
    assert.equal((await t.api("GET", "/v1/zones/lookup?lat=100&lng=0")).status, 422);
    assert.equal((await t.api("GET", "/v1/zones/lookup")).status, 422);
  });
});

describe("bookings", () => {
  test("the server prices the visit; the client cannot", async () => {
    const { token } = await t.login("9876543210");
    const res = await t.api("POST", "/v1/bookings", { token, body: visit() });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const job = res.body;
    assert.equal(job.kind, "booking");
    assert.equal(job.status, "pending_payment");
    assert.match(job.code, /^TN-/);
    assert.deepEqual(job.pricing, { subtotal: 69700, itemBudget: 0, platformFee: 2500, total: 72200, itemCost: null, itemRefund: null });
    assert.deepEqual(job.payment, { status: "unpaid", amountPaid: 0, amountDue: 72200 });
    assert.equal(job.durationMin, 180);
    assert.deepEqual(job.requiredSkills, ["cleaning"]);
    assert.equal(job.title, "Home visit: Kitchen reset ×2, Sweep & mop");
    assert.deepEqual(job.items.map((item: { serviceId: string; quantity: number }) => [item.serviceId, item.quantity]), [["kitchen-reset", 2], ["floors", 1]]);
    assert.equal(job.startCode, null);
    const row = await t.db.query("SELECT helper_payout FROM jobs WHERE id = $1", [job.id]);
    assert.equal(row.rows[0].helper_payout, 55760);

    const tampered = await t.api("POST", "/v1/bookings", { token, body: visit({ total: 1 }) });
    assert.equal(tampered.status, 422);
  });

  test("a visit needing several trades requires all of those skills", async () => {
    const { token } = await t.login("9876543210");
    const res = await t.api("POST", "/v1/bookings", {
      token,
      body: visit({ items: [{ serviceId: "plumbing", quantity: 1 }, { serviceId: "dishes", quantity: 1 }] }),
    });
    assert.deepEqual(res.body.requiredSkills, ["cleaning", "plumbing"]);
  });

  test("rejects unknown, inactive or repeated services", async () => {
    const { token } = await t.login("9876543210");
    const unknown = await t.api("POST", "/v1/bookings", { token, body: visit({ items: [{ serviceId: "massage", quantity: 1 }] }) });
    assert.equal(unknown.status, 422);
    assert.equal(unknown.body.error.code, "unknown_service");
    await t.db.query("UPDATE services SET active = false WHERE id = 'floors'");
    const inactive = await t.api("POST", "/v1/bookings", { token, body: visit() });
    assert.equal(inactive.body.error.code, "unknown_service");
    const repeated = await t.api("POST", "/v1/bookings", {
      token,
      body: visit({ items: [{ serviceId: "dishes", quantity: 1 }, { serviceId: "dishes", quantity: 1 }] }),
    });
    assert.equal(repeated.status, 422);
    const tooMany = await t.api("POST", "/v1/bookings", { token, body: visit({ items: [{ serviceId: "dishes", quantity: 6 }] }) });
    assert.equal(tooMany.status, 422);
  });

  test("rejects visits longer than 8 hours", async () => {
    const { token } = await t.login("9876543210");
    const res = await t.api("POST", "/v1/bookings", {
      token,
      body: visit({ items: [{ serviceId: "home-style-cooking", quantity: 5 }, { serviceId: "furniture-assembly", quantity: 1 }] }),
    });
    assert.equal(res.status, 422);
    assert.equal(res.body.error.code, "visit_too_long");
  });

  test("rejects locations we don't serve", async () => {
    const { token } = await t.login("9876543210");
    const res = await t.api("POST", "/v1/bookings", { token, body: visit(PLACES.mysuru) });
    assert.equal(res.status, 422);
    assert.equal(res.body.error.code, "outside_service_area");
  });

  test("scheduled visits must be 1 hour to 14 days ahead", async () => {
    const { token } = await t.login("9876543210");
    const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
    const missing = await t.api("POST", "/v1/bookings", { token, body: visit({ when: "scheduled" }) });
    assert.equal(missing.status, 422);
    const notAllowed = await t.api("POST", "/v1/bookings", { token, body: visit({ when: "now", scheduledFor: at(120) }) });
    assert.equal(notAllowed.status, 422);
    const soon = await t.api("POST", "/v1/bookings", { token, body: visit({ when: "scheduled", scheduledFor: at(30) }) });
    assert.equal(soon.body.error.code, "invalid_schedule");
    const far = await t.api("POST", "/v1/bookings", { token, body: visit({ when: "scheduled", scheduledFor: at(15 * 24 * 60) }) });
    assert.equal(far.body.error.code, "invalid_schedule");
    const ist = new Date(Date.now() + 3 * 3600_000);
    const withOffset = new Date(ist.getTime() + 5.5 * 3600_000).toISOString().replace("Z", "+05:30");
    const ok = await t.api("POST", "/v1/bookings", { token, body: visit({ when: "scheduled", scheduledFor: withOffset }) });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal(new Date(ok.body.scheduledFor).getTime(), Math.floor(ist.getTime()));
  });

  test("paying opens the job to helpers; it cannot be paid twice or by someone else", async () => {
    const { token } = await t.login("9876543210");
    const other = await t.login("9123456780");
    const job = (await t.api("POST", "/v1/bookings", { token, body: visit() })).body;

    const stranger = await t.api("POST", `/v1/jobs/${job.id}/pay`, { token: other.token });
    assert.equal(stranger.status, 404);

    const paid = await t.api("POST", `/v1/jobs/${job.id}/pay`, { token });
    assert.equal(paid.status, 200);
    assert.equal(paid.body.checkout, null);
    assert.equal(paid.body.job.status, "searching");
    assert.deepEqual(paid.body.job.payment, { status: "paid", amountPaid: 72200, amountDue: 0 });
    assert.ok(paid.body.job.timeline.paidAt);

    const again = await t.api("POST", `/v1/jobs/${job.id}/pay`, { token });
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, "not_awaiting_payment");
  });

  test("customers see their own jobs, newest first", async () => {
    const a = await t.login("9876543210");
    const b = await t.login("9123456780");
    await t.api("POST", "/v1/bookings", { token: a.token, body: visit() });
    await t.api("POST", "/v1/bookings", { token: a.token, body: visit({ items: [{ serviceId: "dishes", quantity: 1 }] }) });
    await t.api("POST", "/v1/bookings", { token: b.token, body: visit() });
    const list = await t.api("GET", "/v1/jobs", { token: a.token });
    assert.equal(list.body.items.length, 2);
    assert.equal(list.body.items[0].title, "Home visit: Dishes & tidy-up");
    assert.equal(list.body.items[0].amount, 17900 + 2500);
    assert.equal((await t.api("GET", "/v1/jobs?as=helper", { token: a.token })).body.items.length, 0);
  });
});
