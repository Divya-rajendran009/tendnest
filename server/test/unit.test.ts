import assert from "node:assert/strict";
import { describe, test } from "node:test";
import pg from "pg";
import { ConfigError, loadConfig } from "../src/config.ts";
import { connectionOptions } from "../src/db/pool.ts";
import { jobCode, safeEqualHex, sha256 } from "../src/lib/crypto.ts";
import { bookingPricing, formatMoney, helpRequestPricing } from "../src/lib/money.ts";
import { maskPhone, normalizePhone } from "../src/lib/phone.ts";
import { checkHelpRequestText } from "../src/lib/policy.ts";

describe("phone numbers", () => {
  test("Indian mobile numbers in common formats normalise to E.164", () => {
    for (const input of ["9876543210", "98765 43210", "+91 98765 43210", "+91-98765-43210", "09876543210", "919876543210", "+919876543210"]) {
      assert.equal(normalizePhone(input), "+919876543210", input);
    }
  });

  test("international numbers are kept", () => {
    assert.equal(normalizePhone("+1 415 555 2671"), "+14155552671");
    assert.equal(normalizePhone("+44 7911 123456"), "+447911123456");
  });

  test("implausible numbers are rejected", () => {
    for (const input of ["", "12345", "5876543210", "+91 5876543210", "+91 98765", "abc9876543210", "+0 123456789", "98765432101234567890"]) {
      assert.equal(normalizePhone(input), null, input);
    }
  });

  test("masking keeps only the country code and last 4 digits", () => {
    assert.equal(maskPhone("+919876543210"), "+91******3210");
  });
});

describe("pricing", () => {
  test("help request: helper keeps the full offer, fee is charged on top with a floor", () => {
    assert.deepEqual(helpRequestPricing(20000, 30000, 10, 1000), { subtotal: 20000, itemBudget: 30000, platformFee: 2000, total: 52000, helperPayout: 20000 });
    assert.equal(helpRequestPricing(5000, 0, 10, 1000).platformFee, 1000);
    assert.equal(helpRequestPricing(12345, 0, 10, 0).platformFee, 1235); // rounds half up
  });

  test("booking: care fee on top, helper gets their share of the task price", () => {
    assert.deepEqual(bookingPricing(69700, 2500, 80), { subtotal: 69700, itemBudget: 0, platformFee: 2500, total: 72200, helperPayout: 55760 });
  });

  test("money is formatted for notifications", () => {
    assert.equal(formatMoney(24900, "INR"), "₹249");
    assert.equal(formatMoney(150050, "INR"), "₹1,500.5");
    assert.equal(formatMoney(1999, "USD"), "USD 19.99");
  });
});

describe("help request policy", () => {
  const strict = { allowFuelErrands: false };

  test("blocks asking a helper to buy or carry fuel", () => {
    for (const text of [
      "Buy petrol and bring it to me",
      "Need 2 litres of petrol near Silk Board",
      "get me a bottle of petrol",
      "bring diesel in a can",
      "petrol in a plastic can please",
      "Please get petrol for my scooter",
      "need fuel, 1 litre",
    ]) {
      const result = checkHelpRequestText(text, strict);
      assert.equal(result.ok, false, text);
      assert.equal(!result.ok && result.code, "fuel_errand_not_allowed", text);
    }
  });

  test("allows asking for help reaching a fuel station", () => {
    for (const text of [
      "My scooter ran out of petrol, can you push it to the nearest petrol pump?",
      "Tow my car to a petrol station",
      "Can you help me reach the petrol bunk",
      "ran out of fuel, get me to a fuel station",
    ]) {
      assert.deepEqual(checkHelpRequestText(text, strict), { ok: true }, text);
    }
  });

  test("fuel errands can be switched on by configuration", () => {
    assert.deepEqual(checkHelpRequestText("Buy petrol and bring it to me", { allowFuelErrands: true }), { ok: true });
  });

  test("blocks weapons, narcotics and alcohol but not everyday words", () => {
    for (const text of ["pick up beer from the shop", "Buy some ganja", "need a gun"]) {
      const result = checkHelpRequestText(text, strict);
      assert.equal(!result.ok && result.code, "prohibited_item", text);
    }
    for (const text of ["My Bullet broke down near Bombay Dyeing", "Pick up my order from the drug store", "Weed the garden and water plants", "Carry my bags to the 3rd floor"]) {
      assert.deepEqual(checkHelpRequestText(text, strict), { ok: true }, text);
    }
  });
});

describe("crypto helpers", () => {
  test("job codes are readable and unambiguous", () => {
    for (let i = 0; i < 200; i += 1) assert.match(jobCode(), /^TN-[A-HJ-NP-Z2-9]{7}$/);
  });

  test("hex comparison", () => {
    assert.equal(safeEqualHex(sha256("a"), sha256("a")), true);
    assert.equal(safeEqualHex(sha256("a"), sha256("b")), false);
    assert.equal(safeEqualHex("", ""), false);
  });
});

describe("configuration", () => {
  const base = { DATABASE_URL: "postgres://localhost/x", OTP_SECRET: "a-real-secret-value-that-is-long-enough-123" };

  test("requires a database URL and a long OTP secret", () => {
    assert.throws(() => loadConfig({ OTP_SECRET: base.OTP_SECRET }), ConfigError);
    assert.throws(() => loadConfig({ DATABASE_URL: base.DATABASE_URL, OTP_SECRET: "short" }), ConfigError);
  });

  test("production refuses the development SMS and payment providers", () => {
    assert.throws(() => loadConfig({ ...base, NODE_ENV: "production" }), /SMS_PROVIDER=console[\s\S]*PAYMENT_PROVIDER=dev/);
  });

  test("defaults are sensible", () => {
    const config = loadConfig(base);
    assert.equal(config.dispatchRadiusM, 5000);
    assert.equal(config.allowFuelErrands, false);
    assert.deepEqual(config.corsOrigins, ["http://localhost:3000"]);
  });
});

describe("managed database connection", () => {
  test("checks the server against the given certificate authority, whatever the address says", () => {
    const options = connectionOptions("postgresql://u:p%40ss@db.example.com:25060/defaultdb?sslmode=require", "CA PEM");
    const client = new pg.Client(options) as unknown as { connectionParameters: { ssl: unknown; host: string; password: string } };
    assert.deepEqual(client.connectionParameters.ssl, { ca: "CA PEM", rejectUnauthorized: true });
    assert.equal(client.connectionParameters.host, "db.example.com");
  });

  test("a local database needs no certificate", () => {
    assert.deepEqual(connectionOptions("postgres://localhost/x"), { connectionString: "postgres://localhost/x" });
  });

  test("the certificate setting accepts escaped line breaks", () => {
    const config = loadConfig({ DATABASE_URL: "x", OTP_SECRET: "a".repeat(32), DATABASE_CA_CERT: "A\\nB\\n" });
    assert.equal(config.databaseCaCert, "A\nB");
  });
});
