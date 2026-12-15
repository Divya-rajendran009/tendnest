import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { collectEvents, startTestApp, type TestApp } from "./helpers.ts";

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

describe("live updates", () => {
  test("a nearby helper hears about a new job the moment it is paid", async () => {
    const customer = await t.login("9876543210");
    const helper = await t.makeHelper("9000000001");
    const job = await t.createHelpRequest(customer.token, {}, false);

    const events = await collectEvents(t.baseUrl, helper.token, (list) => list.some((e) => e.event === "job_available"), {
      onReady: async () => {
        const paid = await t.api("POST", `/v1/jobs/${job.id}/pay`, { token: customer.token });
        assert.equal(paid.status, 200);
      },
    });
    assert.equal(events[0]?.event, "ready");
    const available = events.find((e) => e.event === "job_available");
    assert.ok(available, JSON.stringify(events));
    assert.equal(available.data.data.jobId, job.id);
    assert.match(available.data.body, /earn ₹150/);
  });

  test("the customer sees the helper accept and then move on the map", async () => {
    const customer = await t.login("9876543210");
    const helper = await t.makeHelper("9000000001");
    const job = await t.createHelpRequest(customer.token);

    const events = await collectEvents(t.baseUrl, customer.token, (list) => list.some((e) => e.event === "helper_location"), {
      onReady: async () => {
        await t.api("POST", `/v1/jobs/${job.id}/accept`, { token: helper.token });
        await t.api("POST", "/v1/helper/location", { token: helper.token, body: { lat: 12.939, lng: 77.621 } });
      },
    });
    const names = events.map((e) => e.event);
    assert.deepEqual(names, ["ready", "job_assigned", "helper_location"]);
    assert.deepEqual({ jobId: events[2]!.data.jobId, lat: events[2]!.data.lat, lng: events[2]!.data.lng }, { jobId: job.id, lat: 12.939, lng: 77.621 });
  });

  test("events go only to the person they are for", async () => {
    const customer = await t.login("9876543210");
    const bystander = await t.login("9123456780");
    const helper = await t.makeHelper("9000000001");
    const job = await t.createHelpRequest(customer.token);
    const events = await collectEvents(t.baseUrl, bystander.token, () => false, {
      timeoutMs: 800,
      onReady: async () => {
        await t.api("POST", `/v1/jobs/${job.id}/accept`, { token: helper.token });
      },
    });
    assert.deepEqual(events.map((e) => e.event), ["ready"]);
  });

  test("the stream needs a valid session", async () => {
    for (const method of ["GET", "POST"]) {
      const res = await fetch(t.baseUrl + "/v1/events", { method });
      assert.equal(res.status, 401);
    }
  });

  test("the stream also opens with POST, for hosts that hold back streamed GET responses", async () => {
    const user = await t.login("9876543210");
    const res = await fetch(t.baseUrl + "/v1/events", { method: "POST", headers: { authorization: "Bearer " + user.token } });
    assert.equal(res.status, 200);
    const reader = res.body!.getReader();
    const { value } = await reader.read();
    assert.match(new TextDecoder().decode(value), /^event: ready\n/);
    await reader.cancel();
  });
});

describe("notification inbox", () => {
  test("lists, catches up after a reconnect and marks as read", async () => {
    const customer = await t.login("9876543210");
    const helper = await t.makeHelper("9000000001");
    const job = await t.createHelpRequest(customer.token);
    await t.api("POST", `/v1/jobs/${job.id}/accept`, { token: helper.token });
    await t.api("POST", `/v1/jobs/${job.id}/arrived`, { token: helper.token });

    const inbox = await t.api("GET", "/v1/notifications", { token: customer.token });
    assert.equal(inbox.status, 200);
    assert.deepEqual(inbox.body.items.map((n: { type: string }) => n.type), ["helper_arrived", "job_assigned"]);
    assert.equal(inbox.body.unreadCount, 2);

    const firstId = inbox.body.items[1].id;
    const since = await t.api("GET", `/v1/notifications?after=${firstId}`, { token: customer.token });
    assert.deepEqual(since.body.items.map((n: { type: string }) => n.type), ["helper_arrived"]);

    const read = await t.api("POST", "/v1/notifications/read", { token: customer.token, body: { upToId: firstId } });
    assert.equal(read.body.updated, 1);
    assert.equal((await t.api("GET", "/v1/notifications", { token: customer.token })).body.unreadCount, 1);
    assert.equal((await t.api("GET", "/v1/notifications?after=abc", { token: customer.token })).status, 422);

    // Someone else's inbox is separate.
    const helperInbox = await t.api("GET", "/v1/notifications", { token: helper.token });
    assert.deepEqual(helperInbox.body.items.map((n: { type: string }) => n.type), ["job_available"]);
  });
  test("ids are ordered as numbers, not text", async () => {
    const customer = await t.login("9876543210");
    // Ids 8, 9, 10 and 11 sort differently as text ("10" < "11" < "8" < "9"), so this catches text ordering.
    for (const id of [8, 9, 10, 11]) {
      await t.db.query(
        "INSERT INTO notifications (id, user_id, type, title, body) VALUES ($1, $2, 'test', $3, '')",
        [id, customer.userId, "Note " + id],
      );
    }
    const inbox = await t.api("GET", "/v1/notifications", { token: customer.token });
    assert.deepEqual(inbox.body.items.map((n: { id: string }) => n.id), ["11", "10", "9", "8"]);
    const since = await t.api("GET", "/v1/notifications?after=8", { token: customer.token });
    assert.deepEqual(since.body.items.map((n: { id: string }) => n.id), ["9", "10", "11"]);
    const latest = await t.api("GET", "/v1/notifications?limit=1", { token: customer.token });
    assert.deepEqual(latest.body.items.map((n: { id: string }) => n.id), ["11"]);
  });
});
