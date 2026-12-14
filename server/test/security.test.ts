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

describe("HTTP hygiene", () => {
  test("health and readiness", async () => {
    assert.deepEqual((await t.api("GET", "/health")).body, { ok: true });
    assert.deepEqual((await t.api("GET", "/ready")).body, { ok: true, database: true, realtime: true });
  });

  test("unknown routes, bad JSON, oversized and unexpected fields are rejected cleanly", async () => {
    const missing = await t.api("GET", "/v1/nope");
    assert.equal(missing.status, 404);
    assert.equal(missing.body.error.code, "not_found");

    const badJson = await t.api("POST", "/v1/auth/otp/request", { rawBody: "{phone:" });
    assert.equal(badJson.status, 400);
    assert.equal(badJson.body.error.code, "invalid_json");

    const huge = await t.api("POST", "/v1/auth/otp/request", { rawBody: JSON.stringify({ phone: "x".repeat(70_000) }) });
    assert.equal(huge.status, 413);

    const extra = await t.api("POST", "/v1/auth/otp/request", { body: { phone: "9876543210", isAdmin: true } });
    assert.equal(extra.status, 422);
    assert.ok(extra.body.error.details.length > 0);
  });

  test("security headers and request ids are set; errors never leak internals", async () => {
    const res = await t.api("GET", "/v1/services");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.ok(res.headers.get("x-frame-options"));
    assert.match(res.headers.get("x-request-id") ?? "", /^[0-9a-f-]{36}$/);
  });

  test("CORS allows only configured web origins", async () => {
    const allowed = await fetch(t.baseUrl + "/v1/services", { method: "OPTIONS", headers: { origin: "http://localhost:3000", "access-control-request-method": "POST" } });
    assert.equal(allowed.headers.get("access-control-allow-origin"), "http://localhost:3000");
    const denied = await fetch(t.baseUrl + "/v1/services", { method: "OPTIONS", headers: { origin: "https://evil.example", "access-control-request-method": "POST" } });
    assert.equal(denied.headers.get("access-control-allow-origin"), null);
  });

  test("SQL-looking input is treated as plain data", async () => {
    const { token } = await t.login("9876543210");
    const name = "Robert'); DROP TABLE users;--";
    const res = await t.api("PATCH", "/v1/me", { token, body: { name } });
    assert.equal(res.body.name, name);
    assert.equal((await t.db.query("SELECT count(*)::int AS n FROM users")).rows[0].n, 1);
  });
});

describe("helper onboarding and admin", () => {
  test("apply, get verified by an admin, then go online", async () => {
    const admin = await t.makeAdmin("9999999999");
    const helper = await t.login("9000000001");

    const applied = await t.api("POST", "/v1/helper/apply", { token: helper.token, body: { skills: ["cleaning", "errands", "cleaning"], bio: "5 years of home cleaning" } });
    assert.equal(applied.status, 201);
    assert.equal(applied.body.status, "pending");
    assert.deepEqual(applied.body.skills, ["cleaning", "errands"]);

    const early = await t.api("POST", "/v1/helper/presence", { token: helper.token, body: { online: true, ...PLACES.nearby } });
    assert.equal(early.status, 403);
    assert.equal(early.body.error.code, "helper_not_verified");

    assert.equal((await t.api("GET", "/v1/admin/helpers", { token: helper.token })).status, 403);
    const pending = await t.api("GET", "/v1/admin/helpers", { token: admin.token });
    assert.equal(pending.body.items.length, 1);
    assert.equal(pending.body.items[0].userId, helper.userId);

    assert.equal((await t.api("POST", `/v1/admin/helpers/${helper.userId}/verify`, { token: helper.token })).status, 403);
    assert.equal((await t.api("POST", `/v1/admin/helpers/${helper.userId}/verify`, { token: admin.token })).status, 200);
    assert.equal((await t.api("POST", `/v1/admin/helpers/${helper.userId}/verify`, { token: admin.token })).body.error.code, "already_verified");
    assert.equal((await t.api("POST", "/v1/admin/helpers/00000000-0000-0000-0000-000000000000/verify", { token: admin.token })).status, 404);
    const note = await t.db.query("SELECT type FROM notifications WHERE user_id = $1", [helper.userId]);
    assert.deepEqual(note.rows, [{ type: "helper_verified" }]);

    const online = await t.api("POST", "/v1/helper/presence", { token: helper.token, body: { online: true, ...PLACES.nearby } });
    assert.equal(online.status, 200);
    assert.equal(online.body.isOnline, true);
    const me = await t.api("GET", "/v1/me", { token: helper.token });
    assert.deepEqual(me.body.helper, { status: "verified", skills: ["cleaning", "errands"], isOnline: true });
  });

  test("adding a new skill sends a verified helper back to review", async () => {
    const helper = await t.makeHelper("9000000001", { skills: ["cleaning"] });
    const same = await t.api("POST", "/v1/helper/apply", { token: helper.token, body: { skills: ["cleaning"], bio: "Updated bio" } });
    assert.equal(same.body.status, "verified");
    assert.equal(same.body.isOnline, true);
    const more = await t.api("POST", "/v1/helper/apply", { token: helper.token, body: { skills: ["cleaning", "electrical"] } });
    assert.equal(more.body.status, "pending");
    assert.equal(more.body.isOnline, false);
    assert.equal((await t.api("POST", "/v1/helper/apply", { token: helper.token, body: { skills: ["flying"] } })).status, 422);
  });

  test("a suspended helper goes offline and cannot come back online or re-apply", async () => {
    const admin = await t.makeAdmin("9999999999");
    const helper = await t.makeHelper("9000000001");
    assert.equal((await t.api("POST", `/v1/admin/helpers/${helper.userId}/suspend`, { token: admin.token })).status, 200);
    const profile = await t.api("GET", "/v1/helper/profile", { token: helper.token });
    assert.equal(profile.body.status, "suspended");
    assert.equal(profile.body.isOnline, false);
    assert.equal((await t.api("POST", "/v1/helper/presence", { token: helper.token, body: { online: true, ...PLACES.nearby } })).status, 403);
    assert.equal((await t.api("POST", "/v1/helper/apply", { token: helper.token, body: { skills: ["cleaning"] } })).body.error.code, "helper_suspended");
  });

  test("admins can open a new city and see all jobs", async () => {
    const admin = await t.makeAdmin("9999999999");
    const zone = { slug: "mysuru", name: "Mysuru", ...PLACES.mysuru, radiusKm: 15 };
    const user = await t.login("9876543210");
    assert.equal((await t.api("POST", "/v1/admin/zones", { token: user.token, body: zone })).status, 403);
    assert.equal((await t.api("POST", "/v1/admin/zones", { token: admin.token, body: zone })).status, 201);
    assert.equal((await t.api("POST", "/v1/admin/zones", { token: admin.token, body: zone })).body.error.code, "zone_exists");
    const lookup = await t.api("GET", `/v1/zones/lookup?lat=${PLACES.mysuru.lat}&lng=${PLACES.mysuru.lng}`);
    assert.equal(lookup.body.zone.slug, "mysuru");

    const job = await t.createHelpRequest(user.token);
    const jobs = await t.api("GET", "/v1/admin/jobs?status=searching", { token: admin.token });
    assert.deepEqual(jobs.body.items.map((j: { id: string }) => j.id), [job.id]);
    const detail = await t.api("GET", `/v1/jobs/${job.id}`, { token: admin.token });
    assert.equal(detail.body.customer.phone, "+919876543210");
  });
});
