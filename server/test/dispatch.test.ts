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

const nearby = (token: string) => t.api("GET", "/v1/helper/jobs/nearby", { token });
const accept = (token: string, jobId: string) => t.api("POST", `/v1/jobs/${jobId}/accept`, { token });

async function scheduledBooking(token: string, hoursAhead: number) {
  const scheduledFor = new Date(Date.now() + hoursAhead * 3600_000).toISOString();
  const created = await t.api("POST", "/v1/bookings", {
    token,
    body: { items: [{ serviceId: "dishes", quantity: 1 }], when: "scheduled", scheduledFor, address: ADDRESS, ...PLACES.koramangala },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const paid = await t.api("POST", `/v1/jobs/${created.body.id}/pay`, { token });
  return paid.body.job;
}

describe("who sees a job", () => {
  test("only verified, online, nearby helpers with the right skill, and only after payment", async () => {
    const customer = await t.login("9876543210");
    const near = await t.makeHelper("9000000001");
    const far = await t.makeHelper("9000000002", { place: PLACES.yelahanka });
    const wrongSkill = await t.makeHelper("9000000003", { skills: ["cooking"] });
    const offline = await t.makeHelper("9000000004", { online: false });
    const unverified = await t.makeHelper("9000000005", { verified: false });
    const stale = await t.makeHelper("9000000006");
    await t.db.query("UPDATE helper_profiles SET location_updated_at = now() - interval '10 minutes' WHERE user_id = $1", [stale.userId]);

    const unpaid = await t.createHelpRequest(customer.token, {}, false);
    assert.equal((await nearby(near.token)).body.items.length, 0);

    const job = await t.createHelpRequest(customer.token, { title: "Drop a parcel at the courier office", description: "Call me at 98xxxx when outside" });
    const list = await nearby(near.token);
    assert.equal(list.status, 200);
    assert.equal(list.body.items.length, 1);
    const item = list.body.items[0];
    assert.equal(item.id, job.id);
    assert.equal(item.earnings, 15000);
    assert.ok(item.distanceKm > 0.4 && item.distanceKm < 1.2, String(item.distanceKm));
    // No exact address, coordinates or phone before accepting.
    assert.deepEqual(Object.keys(item).sort(), [
      "category", "code", "createdAt", "currency", "description", "distanceKm", "durationMin", "earnings", "expiresAt", "id", "itemBudget", "items", "kind", "scheduledFor", "title",
    ]);
    assert.ok(!JSON.stringify(item).includes(ADDRESS));
    assert.ok(unpaid.id !== item.id);

    assert.equal((await nearby(far.token)).body.items.length, 0);
    assert.equal((await nearby(wrongSkill.token)).body.items.length, 0);
    assert.equal((await nearby(offline.token)).body.error.code, "not_online");
    assert.equal((await nearby(unverified.token)).body.error.code, "helper_not_verified");
    assert.equal((await nearby(stale.token)).body.error.code, "not_online");

    const notified = await t.db.query("SELECT user_id FROM notifications WHERE type = 'job_available'");
    assert.deepEqual(notified.rows.map((row) => row.user_id), [near.userId]);
  });

  test("a customer who is also a helper never sees or takes their own job", async () => {
    const both = await t.makeHelper("9876543210");
    const job = await t.createHelpRequest(both.token);
    assert.equal((await nearby(both.token)).body.items.length, 0);
    const res = await accept(both.token, job.id);
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "own_job");
  });

  test("helpers must be verified, online and have the skill to accept", async () => {
    const customer = await t.login("9876543210");
    const job = await t.createHelpRequest(customer.token);
    const cook = await t.makeHelper("9000000001", { skills: ["cooking"] });
    const missing = await accept(cook.token, job.id);
    assert.equal(missing.status, 403);
    assert.equal(missing.body.error.code, "missing_skill");

    const unverified = await t.makeHelper("9000000002", { verified: false });
    assert.equal((await accept(unverified.token, job.id)).body.error.code, "helper_not_verified");

    const customerOnly = await t.login("9000000003");
    assert.equal((await accept(customerOnly.token, job.id)).status, 404);

    const mover = await t.makeHelper("9000000004");
    await t.api("POST", "/v1/helper/location", { token: mover.token, body: PLACES.yelahanka });
    const tooFar = await accept(mover.token, job.id);
    assert.equal(tooFar.body.error.code, "too_far");
  });
});

describe("accepting", () => {
  test("when many helpers accept at the same moment, exactly one wins", async () => {
    const customer = await t.login("9876543210");
    const helpers = await Promise.all(Array.from({ length: 6 }, (_, i) => t.makeHelper(`900000000${i}`)));
    const job = await t.createHelpRequest(customer.token);

    const results = await Promise.all(helpers.map((helper) => accept(helper.token, job.id)));
    const winners = results.filter((res) => res.status === 200);
    const losers = results.filter((res) => res.status !== 200);
    assert.equal(winners.length, 1);
    assert.ok(losers.every((res) => res.status === 409 && res.body.error.code === "job_unavailable"));

    const row = await t.db.query("SELECT status, helper_id FROM jobs WHERE id = $1", [job.id]);
    assert.equal(row.rows[0].status, "assigned");
    const winnerIndex = results.findIndex((res) => res.status === 200);
    assert.equal(row.rows[0].helper_id, helpers[winnerIndex]!.userId);
    const assignedNotes = await t.db.query("SELECT count(*)::int AS n FROM notifications WHERE type = 'job_assigned'");
    assert.equal(assignedNotes.rows[0].n, 1);
    assert.equal((await nearby(helpers[0]!.token)).body.items.length, 0);
  });

  test("a helper on an instant job can't take another instant job", async () => {
    const customer = await t.login("9876543210");
    const helper = await t.makeHelper("9000000001");
    const first = await t.createHelpRequest(customer.token);
    const second = await t.createHelpRequest(customer.token, { title: "Second errand nearby" });
    assert.equal((await accept(helper.token, first.id)).status, 200);
    const res = await accept(helper.token, second.id);
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "helper_busy");
  });

  test("a helper can't hold two scheduled jobs whose times overlap", async () => {
    const customer = await t.login("9876543210");
    const helper = await t.makeHelper("9000000001");
    const at3h = await scheduledBooking(customer.token, 3);
    const at3h30 = await scheduledBooking(customer.token, 3.5); // dishes take 45 min, so this overlaps
    const at6h = await scheduledBooking(customer.token, 6);

    assert.equal((await accept(helper.token, at3h.id)).status, 200);
    const clash = await accept(helper.token, at3h30.id);
    assert.equal(clash.status, 409);
    assert.equal(clash.body.error.code, "schedule_conflict");
    assert.equal((await accept(helper.token, at6h.id)).status, 200);
    // Taking an instant job now is still fine: it doesn't overlap the later visits.
    const instant = await t.createHelpRequest(customer.token);
    assert.equal((await accept(helper.token, instant.id)).status, 200);
  });

  test("overlapping accepts sent at the same time cannot both succeed", async () => {
    const customer = await t.login("9876543210");
    const helper = await t.makeHelper("9000000001");
    const a = await scheduledBooking(customer.token, 3);
    const b = await scheduledBooking(customer.token, 3.25);
    const results = await Promise.all([accept(helper.token, a.id), accept(helper.token, b.id)]);
    assert.deepEqual(results.map((res) => res.status).sort(), [200, 409]);
    const assigned = await t.db.query("SELECT count(*)::int AS n FROM jobs WHERE helper_id = $1", [helper.userId]);
    assert.equal(assigned.rows[0].n, 1);
  });

  test("going offline hides jobs; location updates need you to be online", async () => {
    const helper = await t.makeHelper("9000000001");
    await t.api("POST", "/v1/helper/presence", { token: helper.token, body: { online: false } });
    assert.equal((await nearby(helper.token)).body.error.code, "not_online");
    const loc = await t.api("POST", "/v1/helper/location", { token: helper.token, body: PLACES.nearby });
    assert.equal(loc.body.error.code, "not_online");
    const noLocation = await t.api("POST", "/v1/helper/presence", { token: helper.token, body: { online: true } });
    assert.equal(noLocation.status, 422);
  });
});
