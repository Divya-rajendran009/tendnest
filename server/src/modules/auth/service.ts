import type { AppDeps } from "../../context.ts";
import { withTx, type Db, type Queryable } from "../../db/pool.ts";
import { AppError, forbidden, tooMany } from "../../http/errors.ts";
import { hmacSha256, newSessionToken, numericCode, safeEqualHex, sha256 } from "../../lib/crypto.ts";
import { maskPhone } from "../../lib/phone.ts";

const MAX_CODE_ATTEMPTS = 5;

function codeHash(secret: string, phone: string, code: string): string {
  return hmacSha256(secret, phone + ":" + code);
}

export async function requestLoginCode(deps: AppDeps, phone: string, ip: string) {
  const { config, db } = deps;
  const recent = await db.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM otp_challenges WHERE phone = $1 AND created_at > now() - interval '1 hour'",
    [phone],
  );
  if ((recent.rows[0]?.count ?? 0) >= config.otpMaxPerPhonePerHour) {
    throw tooMany("too_many_codes", "Too many login codes were requested for this number. Try again in an hour.");
  }

  const code = numericCode(6);
  await db.query(
    `INSERT INTO otp_challenges (phone, code_hash, expires_at, ip)
     VALUES ($1, $2, now() + make_interval(secs => $3), $4)`,
    [phone, codeHash(config.otpSecret, phone, code), config.otpTtlSeconds, ip],
  );

  try {
    await deps.sms.sendLoginCode(phone, code);
  } catch (error) {
    deps.log.error("sending login code failed", { phone: maskPhone(phone), error: (error as Error).message });
    throw new AppError(502, "sms_failed", "We couldn't send the code right now. Please try again.");
  }

  // Only with the development console provider, which production config refuses.
  // Admin codes are never returned: on a test server that is online, anyone who knows an
  // admin's number could otherwise log in as them. Admins read the code from the server log.
  const showCode = deps.sms.exposesCodes && !config.isProduction && !(await isAdminPhone(db, phone));
  return { expiresInSeconds: config.otpTtlSeconds, ...(showCode ? { devCode: code } : {}) };
}

async function isAdminPhone(db: Queryable, phone: string): Promise<boolean> {
  const { rowCount } = await db.query("SELECT 1 FROM users WHERE phone = $1 AND is_admin", [phone]);
  return rowCount !== 0;
}

/**
 * Makes an existing account an admin. Logs it out everywhere and cancels pending codes,
 * because a test server may have shown this number's codes to anyone until now.
 * Returns false if there is no such account.
 */
export async function grantAdmin(db: Db, phone: string): Promise<boolean> {
  return withTx(db, async (tx) => {
    const { rows } = await tx.query<{ id: string }>("UPDATE users SET is_admin = true WHERE phone = $1 RETURNING id", [phone]);
    const user = rows[0];
    if (!user) return false;
    await tx.query("DELETE FROM sessions WHERE user_id = $1", [user.id]);
    await tx.query("DELETE FROM otp_challenges WHERE phone = $1", [phone]);
    return true;
  });
}

type VerifyOutcome =
  | { ok: true; token: string; user: { id: string; phone: string; name: string | null; isAdmin: boolean }; isNewUser: boolean }
  | { ok: false; error: AppError };

export async function verifyLoginCode(deps: AppDeps, phone: string, code: string) {
  const { config, db } = deps;
  // Failed attempts must be saved, so errors are returned from the transaction and thrown after it commits.
  const outcome = await withTx<VerifyOutcome>(db, async (tx) => {
    const { rows } = await tx.query<{ id: string; code_hash: string; attempts: number }>(
      `SELECT id, code_hash, attempts FROM otp_challenges
        WHERE phone = $1 AND consumed_at IS NULL AND expires_at > now()
        ORDER BY created_at DESC LIMIT 1
        FOR UPDATE`,
      [phone],
    );
    const challenge = rows[0];
    if (!challenge) {
      return { ok: false, error: new AppError(400, "code_expired", "This code has expired. Request a new one.") };
    }
    if (challenge.attempts >= MAX_CODE_ATTEMPTS) {
      return { ok: false, error: tooMany("too_many_attempts", "Too many wrong codes. Request a new one.") };
    }
    if (!safeEqualHex(challenge.code_hash, codeHash(config.otpSecret, phone, code))) {
      await tx.query("UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = $1", [challenge.id]);
      return { ok: false, error: new AppError(400, "wrong_code", "That code is not right. Check the SMS and try again.") };
    }

    await tx.query("UPDATE otp_challenges SET consumed_at = now() WHERE phone = $1 AND consumed_at IS NULL", [phone]);

    const inserted = await tx.query<{ id: string }>(
      "INSERT INTO users (phone) VALUES ($1) ON CONFLICT (phone) DO NOTHING RETURNING id",
      [phone],
    );
    const userResult = await tx.query<{ id: string; phone: string; name: string | null; is_admin: boolean; status: string }>(
      "SELECT id, phone, name, is_admin, status FROM users WHERE phone = $1",
      [phone],
    );
    const user = userResult.rows[0];
    if (!user) throw new Error("user row missing after upsert");
    if (user.status !== "active") {
      return { ok: false, error: forbidden("account_blocked", "This account has been blocked. Contact support.") };
    }

    const token = newSessionToken();
    await tx.query(
      "INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))",
      [user.id, sha256(token), config.sessionTtlDays],
    );
    return {
      ok: true,
      token,
      user: { id: user.id, phone: user.phone, name: user.name, isAdmin: user.is_admin },
      isNewUser: inserted.rowCount === 1,
    };
  });

  if (!outcome.ok) throw outcome.error;
  return { token: outcome.token, user: outcome.user, isNewUser: outcome.isNewUser };
}

export async function logout(deps: AppDeps, tokenHash: string): Promise<void> {
  await deps.db.query("DELETE FROM sessions WHERE token_hash = $1", [tokenHash]);
}
