import type { MiddlewareHandler } from "hono";
import type { AppDeps, AppEnv } from "../context.ts";
import { sha256 } from "../lib/crypto.ts";
import { forbidden, unauthorized } from "./errors.ts";

const BEARER = /^Bearer (tn_[A-Za-z0-9_-]{43})$/;

export function requireAuth(deps: AppDeps): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const match = BEARER.exec(c.req.header("authorization") ?? "");
    if (!match?.[1]) throw unauthorized("Log in to continue.");
    const tokenHash = sha256(match[1]);
    const { rows } = await deps.db.query<{ id: string; phone: string; name: string | null; is_admin: boolean; status: string }>(
      `SELECT u.id, u.phone, u.name, u.is_admin, u.status
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = $1 AND s.expires_at > now() AND u.deleted_at IS NULL`,
      [tokenHash],
    );
    const row = rows[0];
    if (!row) throw unauthorized();
    if (row.status !== "active") throw forbidden("account_blocked", "This account has been blocked. Contact support.");
    c.set("user", { id: row.id, phone: row.phone, name: row.name, isAdmin: row.is_admin });
    c.set("sessionTokenHash", tokenHash);
    await next();
  };
}

export function requireAdmin(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (!c.get("user").isAdmin) throw forbidden("admin_only", "Only administrators can do this.");
    await next();
  };
}
