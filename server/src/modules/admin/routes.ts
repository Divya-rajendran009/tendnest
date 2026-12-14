import { Hono, type Context } from "hono";
import { z } from "zod";
import type { AppDeps, AppEnv } from "../../context.ts";
import { requireAdmin, requireAuth } from "../../http/auth.ts";
import { conflict, notFound, pgCode } from "../../http/errors.ts";
import { readJson, readQuery } from "../../http/validate.ts";
import { latField, lngField } from "../catalog/routes.ts";
import { notifyUsers } from "../notifications/service.ts";
import { withTx } from "../../db/pool.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function userIdParam(c: Context<AppEnv>): string {
  const id = c.req.param("userId") ?? "";
  if (!UUID.test(id)) throw notFound("Helper not found.");
  return id.toLowerCase();
}

export function adminRoutes(deps: AppDeps) {
  const app = new Hono<AppEnv>();
  const guard = [requireAuth(deps), requireAdmin()] as const;

  app.get("/admin/helpers", ...guard, async (c) => {
    const query = readQuery(c, z.object({ status: z.enum(["pending", "verified", "suspended"]).default("pending") }));
    const { rows } = await deps.db.query<{
      user_id: string; name: string | null; phone: string; status: string; skills: string[]; bio: string | null; created_at: Date;
    }>(
      `SELECT h.user_id, u.name, u.phone, h.status, h.skills, h.bio, h.created_at
         FROM helper_profiles h JOIN users u ON u.id = h.user_id
        WHERE h.status = $1 ORDER BY h.created_at LIMIT 200`,
      [query.status],
    );
    return c.json({
      items: rows.map((row) => ({
        userId: row.user_id,
        name: row.name,
        phone: row.phone,
        status: row.status,
        skills: row.skills,
        bio: row.bio,
        appliedAt: row.created_at.toISOString(),
      })),
    });
  });

  // Verify only after identity (Aadhaar/DigiLocker), police verification and a skills check are done off-platform.
  app.post("/admin/helpers/:userId/verify", ...guard, async (c) => {
    const userId = userIdParam(c);
    const admin = c.get("user");
    await withTx(deps.db, async (tx) => {
      const result = await tx.query(
        `UPDATE helper_profiles SET status = 'verified', verified_at = now(), verified_by = $2, updated_at = now()
          WHERE user_id = $1 AND status <> 'verified'`,
        [userId, admin.id],
      );
      if (result.rowCount === 0) {
        const exists = await tx.query("SELECT 1 FROM helper_profiles WHERE user_id = $1", [userId]);
        if (exists.rowCount === 0) throw notFound("Helper not found.");
        throw conflict("already_verified", "This helper is already verified.");
      }
      await notifyUsers(tx, [userId], {
        type: "helper_verified",
        title: "You're verified!",
        body: "Go online to start receiving jobs near you.",
      });
    });
    return c.json({ ok: true });
  });

  app.post("/admin/helpers/:userId/suspend", ...guard, async (c) => {
    const userId = userIdParam(c);
    const result = await deps.db.query(
      "UPDATE helper_profiles SET status = 'suspended', is_online = false, updated_at = now() WHERE user_id = $1",
      [userId],
    );
    if (result.rowCount === 0) throw notFound("Helper not found.");
    return c.json({ ok: true });
  });

  app.post("/admin/zones", ...guard, async (c) => {
    const body = await readJson(
      c,
      z.strictObject({
        slug: z.string().regex(/^[a-z0-9-]{2,60}$/),
        name: z.string().trim().min(2).max(80),
        lat: latField,
        lng: lngField,
        radiusKm: z.number().min(0.5).max(200),
        currency: z.string().regex(/^[A-Z]{3}$/).default("INR"),
        timezone: z.string().min(3).max(60).default("Asia/Kolkata"),
        minHelpOffer: z.number().int().positive().default(4900),
      }),
    );
    try {
      const { rows } = await deps.db.query<{ id: string }>(
        `INSERT INTO zones (slug, name, center, radius_m, currency, timezone, min_help_offer)
         VALUES ($1, $2, ST_SetSRID(ST_MakePoint($4, $3), 4326)::geography, $5, $6, $7, $8)
         RETURNING id`,
        [body.slug, body.name, body.lat, body.lng, Math.round(body.radiusKm * 1000), body.currency, body.timezone, body.minHelpOffer],
      );
      return c.json({ id: rows[0]?.id, slug: body.slug }, 201);
    } catch (error) {
      if (pgCode(error) === "23505") throw conflict("zone_exists", "A zone with this slug already exists.");
      throw error;
    }
  });

  app.get("/admin/jobs", ...guard, async (c) => {
    const query = readQuery(c, z.object({ status: z.string().regex(/^[a-z_]{3,20}$/).optional() }));
    const { rows } = await deps.db.query<{
      id: string; code: string; kind: string; status: string; title: string; total: number; payment_status: string; created_at: Date;
    }>(
      `SELECT id, code, kind, status, title, total, payment_status, created_at
         FROM jobs WHERE ($1::text IS NULL OR status = $1) ORDER BY created_at DESC LIMIT 200`,
      [query.status ?? null],
    );
    return c.json({
      items: rows.map((row) => ({
        id: row.id,
        code: row.code,
        kind: row.kind,
        status: row.status,
        title: row.title,
        total: row.total,
        paymentStatus: row.payment_status,
        createdAt: row.created_at.toISOString(),
      })),
    });
  });

  return app;
}
