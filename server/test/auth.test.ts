import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { grantAdmin } from "../src/modules/auth/service.ts";
import { startTestApp, type TestApp } from "./helpers.ts";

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

async function requestCode(phone: string) {
  const res = await t.api("POST", "/v1/auth/otp/request", { body: { phone } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.devCode as string;
}

describe("phone login", () => {
  test("first login creates the account; later logins reuse it", async () => {
    const code = await requestCode("98765 43210");
    assert.match(code, /^[0-9]{6}$/);
    const first = await t.api("POST", "/v1/auth/otp/verify", { body: { phone: "+91 98765 43210", code } });
    assert.equal(first.status, 200);
    assert.equal(first.body.isNewUser, true);
    assert.equal(first.body.user.phone, "+919876543210");
    assert.match(first.body.token, /^tn_[A-Za-z0-9_-]{43}$/);

    const me = await t.api("GET", "/v1/me", { token: first.body.token });
    assert.equal(me.status, 200);
    assert.deepEqual(me.body, { id: first.body.user.id, phone: "+919876543210", name: null, isAdmin: false, helper: null });

    const second = await t.login("09876543210");
    assert.equal(second.userId, first.body.user.id);
    const sessions = await t.db.query("SELECT count(*)::int AS n FROM sessions WHERE user_id = $1", [second.userId]);
    assert.equal(sessions.rows[0].n, 2);
  });

  test("tokens are stored only as hashes", async () => {
    const { token } = await t.login("9876543210");
    const rows = await t.db.query("SELECT token_hash FROM sessions");
    assert.equal(rows.rowCount, 1);
    assert.notEqual(rows.rows[0].token_hash, token);
    const codes = await t.db.query("SELECT code_hash FROM otp_challenges");
    assert.match(codes.rows[0].code_hash, /^[0-9a-f]{64}$/);
  });

  test("invalid phone numbers are rejected", async () => {
    const res = await t.api("POST", "/v1/auth/otp/request", { body: { phone: "12345" } });
    assert.equal(res.status, 422);
    assert.equal(res.body.error.code, "validation_error");
  });

  test("a wrong code is rejected, and five wrong codes lock the code", async () => {
    const code = await requestCode("9876543210");
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i += 1) {
      const res = await t.api("POST", "/v1/auth/otp/verify", { body: { phone: "9876543210", code: wrong } });
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, "wrong_code");
    }
    const locked = await t.api("POST", "/v1/auth/otp/verify", { body: { phone: "9876543210", code } });
    assert.equal(locked.status, 429);
    assert.equal(locked.body.error.code, "too_many_attempts");
  });

  test("a code works only once and only before it expires", async () => {
    const code = await requestCode("9876543210");
    const ok = await t.api("POST", "/v1/auth/otp/verify", { body: { phone: "9876543210", code } });
    assert.equal(ok.status, 200);
    const reused = await t.api("POST", "/v1/auth/otp/verify", { body: { phone: "9876543210", code } });
    assert.equal(reused.body.error.code, "code_expired");

    const code2 = await requestCode("9876543210");
    await t.db.query("UPDATE otp_challenges SET expires_at = now() - interval '1 second'");
    const expired = await t.api("POST", "/v1/auth/otp/verify", { body: { phone: "9876543210", code: code2 } });
    assert.equal(expired.status, 400);
    assert.equal(expired.body.error.code, "code_expired");
  });

  test("a newer code replaces older ones", async () => {
    const older = await requestCode("9876543210");
    const newer = await requestCode("9876543210");
    if (older !== newer) {
      const res = await t.api("POST", "/v1/auth/otp/verify", { body: { phone: "9876543210", code: older } });
      assert.equal(res.body.error.code, "wrong_code");
    }
    const ok = await t.api("POST", "/v1/auth/otp/verify", { body: { phone: "9876543210", code: newer } });
    assert.equal(ok.status, 200);
  });

  test("codes per phone number are limited per hour", async () => {
    await t.db.query(
      "INSERT INTO otp_challenges (phone, code_hash, expires_at) SELECT '+919876543210', 'x', now() FROM generate_series(1, 100)",
    );
    const res = await t.api("POST", "/v1/auth/otp/request", { body: { phone: "9876543210" } });
    assert.equal(res.status, 429);
    assert.equal(res.body.error.code, "too_many_codes");
  });

  test("logout ends the session", async () => {
    const { token } = await t.login("9876543210");
    assert.equal((await t.api("POST", "/v1/auth/logout", { token })).status, 200);
    const me = await t.api("GET", "/v1/me", { token });
    assert.equal(me.status, 401);
  });

  test("missing, malformed, expired or blocked sessions are refused", async () => {
    assert.equal((await t.api("GET", "/v1/me")).status, 401);
    assert.equal((await t.api("GET", "/v1/me", { headers: { authorization: "Bearer nonsense" } })).status, 401);
    assert.equal((await t.api("GET", "/v1/me", { token: "tn_" + "a".repeat(43) })).status, 401);

    const { token, userId } = await t.login("9876543210");
    await t.db.query("UPDATE sessions SET expires_at = now() - interval '1 second'");
    assert.equal((await t.api("GET", "/v1/me", { token })).status, 401);

    const again = await t.login("9876543210");
    await t.db.query("UPDATE users SET status = 'blocked' WHERE id = $1", [userId]);
    const blocked = await t.api("GET", "/v1/me", { token: again.token });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.error.code, "account_blocked");
    const code = await requestCode("9876543210");
    const login = await t.api("POST", "/v1/auth/otp/verify", { body: { phone: "9876543210", code } });
    assert.equal(login.status, 403);
  });

  test("users can set their name", async () => {
    const { token } = await t.login("9876543210");
    const res = await t.api("PATCH", "/v1/me", { token, body: { name: "  Priya  " } });
    assert.equal(res.status, 200);
    assert.equal(res.body.name, "Priya");
    assert.equal((await t.api("PATCH", "/v1/me", { token, body: { name: "" } })).status, 422);
  });
});

describe("rate limiting", () => {
  test("login endpoints are limited per IP address", async () => {
    const limited = await startTestApp({ AUTH_RATE_LIMIT_PER_15_MIN: "3" });
    try {
      for (let i = 0; i < 3; i += 1) {
        const res = await limited.api("POST", "/v1/auth/otp/request", { body: { phone: "12" } });
        assert.equal(res.status, 422);
      }
      const blocked = await limited.api("POST", "/v1/auth/otp/request", { body: { phone: "9876543210" } });
      assert.equal(blocked.status, 429);
      assert.equal(blocked.body.error.code, "rate_limited");
      assert.ok(Number(blocked.headers.get("retry-after")) > 0);
      // Other endpoints are not affected by the login limit.
      assert.equal((await limited.api("GET", "/v1/services")).status, 200);
    } finally {
      await limited.close();
    }
  });
});

describe("admin login in test mode", () => {
  const phone = "+919876543210";

  test("an admin's code is never returned, and still works when read from the log", async () => {
    const before = await t.login(phone);
    const pendingCode = await requestCode(phone);
    assert.equal(await grantAdmin(t.db, phone), true);

    // Anyone who used a code shown before the account became an admin is locked out.
    assert.equal((await t.api("GET", "/v1/me", { token: before.token })).status, 401);
    assert.equal((await t.api("POST", "/v1/auth/otp/verify", { body: { phone, code: pendingCode } })).status, 400);

    const sms = t.deps.sms;
    const sent: string[] = [];
    t.deps.sms = { name: "test", exposesCodes: true, sendLoginCode: async (_phone, code) => void sent.push(code) };
    try {
      const res = await t.api("POST", "/v1/auth/otp/request", { body: { phone } });
      assert.equal(res.status, 200);
      assert.deepEqual(Object.keys(res.body), ["expiresInSeconds"]);
    } finally {
      t.deps.sms = sms;
    }
    const verified = await t.api("POST", "/v1/auth/otp/verify", { body: { phone, code: sent[0] } });
    assert.equal(verified.status, 200);
    assert.equal(verified.body.user.isAdmin, true);
  });

  test("making an unknown number an admin does nothing", async () => {
    assert.equal(await grantAdmin(t.db, "+919000000009"), false);
  });
});
