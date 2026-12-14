import { Hono } from "hono";
import { z } from "zod";
import type { AppDeps, AppEnv } from "../../context.ts";
import { requireAuth } from "../../http/auth.ts";
import { notFound } from "../../http/errors.ts";
import { readJson } from "../../http/validate.ts";
import { normalizePhone } from "../../lib/phone.ts";
import { deleteAccount } from "./delete-account.ts";
import { logout, requestLoginCode, verifyLoginCode } from "./service.ts";

const phoneField = z
  .string()
  .max(32)
  .transform((value, ctx) => {
    const phone = normalizePhone(value);
    if (!phone) {
      ctx.addIssue({ code: "custom", message: "Enter a valid mobile number, for example 9876543210 or +919876543210." });
      return z.NEVER;
    }
    return phone;
  });

export function authRoutes(deps: AppDeps) {
  const app = new Hono<AppEnv>();
  const auth = requireAuth(deps);

  app.post("/auth/otp/request", async (c) => {
    const body = await readJson(c, z.strictObject({ phone: phoneField }));
    return c.json(await requestLoginCode(deps, body.phone, c.get("ip")));
  });

  app.post("/auth/otp/verify", async (c) => {
    const body = await readJson(c, z.strictObject({ phone: phoneField, code: z.string().regex(/^[0-9]{6}$/, "Enter the 6-digit code.") }));
    return c.json(await verifyLoginCode(deps, body.phone, body.code));
  });

  app.post("/auth/logout", auth, async (c) => {
    await logout(deps, c.get("sessionTokenHash"));
    return c.json({ ok: true });
  });

  app.get("/me", auth, async (c) => {
    const user = c.get("user");
    const { rows } = await deps.db.query<{ status: string; skills: string[]; is_online: boolean }>(
      "SELECT status, skills, is_online FROM helper_profiles WHERE user_id = $1",
      [user.id],
    );
    const helper = rows[0];
    return c.json({
      ...user,
      helper: helper ? { status: helper.status, skills: helper.skills, isOnline: helper.is_online } : null,
    });
  });

  app.patch("/me", auth, async (c) => {
    const body = await readJson(c, z.strictObject({ name: z.string().trim().min(1).max(80) }));
    const { rows } = await deps.db.query<{ id: string; phone: string; name: string | null; is_admin: boolean }>(
      "UPDATE users SET name = $2 WHERE id = $1 RETURNING id, phone, name, is_admin",
      [c.get("user").id, body.name],
    );
    const row = rows[0];
    if (!row) throw notFound();
    return c.json({ id: row.id, phone: row.phone, name: row.name, isAdmin: row.is_admin });
  });

  // Permanent. The client must send {"confirm": true} so a stray request can't delete an account.
  app.post("/me/delete", auth, async (c) => {
    await readJson(c, z.strictObject({ confirm: z.literal(true, "Confirm that you want to delete your account.") }));
    await deleteAccount(deps, c.get("user").id);
    return c.json({ ok: true });
  });

  return app;
}
