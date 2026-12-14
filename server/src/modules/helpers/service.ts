import type { AppDeps } from "../../context.ts";
import type { Queryable } from "../../db/pool.ts";
import { withTx } from "../../db/pool.ts";
import { conflict, forbidden, notFound } from "../../http/errors.ts";
import type { Skill } from "../../lib/skills.ts";
import { publish } from "../../realtime/events.ts";

export type HelperProfileView = {
  userId: string;
  status: string;
  skills: string[];
  bio: string | null;
  isOnline: boolean;
  location: { lat: number; lng: number; updatedAt: string } | null;
  rating: number | null;
  ratingCount: number;
  completedJobs: number;
};

export async function getHelperProfile(db: Queryable, userId: string): Promise<HelperProfileView | null> {
  const { rows } = await db.query<{
    user_id: string; status: string; skills: string[]; bio: string | null; is_online: boolean;
    lat: number | null; lng: number | null; location_updated_at: Date | null;
    rating: number | null; rating_count: number; completed_jobs: number;
  }>(
    `SELECT h.user_id, h.status, h.skills, h.bio, h.is_online,
            ST_Y(h.location::geometry) AS lat, ST_X(h.location::geometry) AS lng, h.location_updated_at,
            (SELECT round(avg(r.rating), 2)::float8 FROM reviews r WHERE r.reviewee_id = h.user_id) AS rating,
            (SELECT count(*)::int FROM reviews r WHERE r.reviewee_id = h.user_id) AS rating_count,
            (SELECT count(*)::int FROM jobs j WHERE j.helper_id = h.user_id AND j.status = 'completed') AS completed_jobs
       FROM helper_profiles h WHERE h.user_id = $1`,
    [userId],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    userId: row.user_id,
    status: row.status,
    skills: row.skills,
    bio: row.bio,
    isOnline: row.is_online,
    location:
      row.lat !== null && row.lng !== null && row.location_updated_at
        ? { lat: row.lat, lng: row.lng, updatedAt: row.location_updated_at.toISOString() }
        : null,
    rating: row.rating,
    ratingCount: row.rating_count,
    completedJobs: row.completed_jobs,
  };
}

/**
 * Creates or updates a helper application. Adding a skill the helper was not verified for
 * sends the profile back to review, so nobody can add "electrical" to a verified cleaning profile.
 */
export async function applyAsHelper(deps: AppDeps, userId: string, input: { skills: Skill[]; bio?: string | undefined }) {
  const skills = [...new Set(input.skills)].sort();
  await withTx(deps.db, async (tx) => {
    const { rows } = await tx.query<{ skills: string[]; status: string }>(
      "SELECT skills, status FROM helper_profiles WHERE user_id = $1 FOR UPDATE",
      [userId],
    );
    const existing = rows[0];
    if (!existing) {
      await tx.query("INSERT INTO helper_profiles (user_id, skills, bio) VALUES ($1, $2, $3)", [userId, skills, input.bio ?? null]);
      return;
    }
    if (existing.status === "suspended") throw forbidden("helper_suspended", "Your helper account is suspended. Contact support.");
    const addsSkill = skills.some((skill) => !existing.skills.includes(skill));
    await tx.query(
      `UPDATE helper_profiles
          SET skills = $2, bio = $3, updated_at = now(),
              status = CASE WHEN $4::boolean THEN 'pending' ELSE status END,
              is_online = CASE WHEN $4::boolean THEN false ELSE is_online END
        WHERE user_id = $1`,
      [userId, skills, input.bio ?? null, addsSkill],
    );
  });
  return getHelperProfile(deps.db, userId);
}

export async function setPresence(deps: AppDeps, userId: string, input: { online: boolean; lat?: number | undefined; lng?: number | undefined }) {
  const { rows } = await deps.db.query<{ status: string }>("SELECT status FROM helper_profiles WHERE user_id = $1", [userId]);
  const profile = rows[0];
  if (!profile) throw notFound("Apply as a helper first.");
  if (input.online) {
    if (profile.status !== "verified") {
      throw forbidden("helper_not_verified", "Your helper profile is not verified yet, so you can't go online.");
    }
    await deps.db.query(
      `UPDATE helper_profiles
          SET is_online = true, location = ST_SetSRID(ST_MakePoint($3, $2), 4326)::geography,
              location_updated_at = now(), updated_at = now()
        WHERE user_id = $1`,
      [userId, input.lat, input.lng],
    );
  } else {
    await deps.db.query("UPDATE helper_profiles SET is_online = false, updated_at = now() WHERE user_id = $1", [userId]);
  }
  return getHelperProfile(deps.db, userId);
}

/** Location heartbeat from the helper app. While on a job, the customer sees it live. */
export async function updateLocation(deps: AppDeps, userId: string, lat: number, lng: number) {
  const updated = await deps.db.query(
    `UPDATE helper_profiles
        SET location = ST_SetSRID(ST_MakePoint($3, $2), 4326)::geography, location_updated_at = now()
      WHERE user_id = $1 AND is_online AND status = 'verified'`,
    [userId, lat, lng],
  );
  if (updated.rowCount === 0) throw conflict("not_online", "Go online before sharing your location.");

  const { rows } = await deps.db.query<{ id: string; customer_id: string }>(
    "SELECT id, customer_id FROM jobs WHERE helper_id = $1 AND status IN ('assigned', 'arrived', 'in_progress')",
    [userId],
  );
  const at = new Date().toISOString();
  for (const job of rows) {
    await publish(deps.db, { userId: job.customer_id, event: "helper_location", data: { jobId: job.id, lat, lng, at } });
  }
  return { ok: true, activeJobs: rows.length };
}

/** Open jobs this helper could accept right now, nearest first. Exact addresses are hidden until accepted. */
export async function nearbyJobs(deps: AppDeps, userId: string) {
  const { config, db } = deps;
  const profile = await db.query<{ status: string; is_online: boolean; fresh: boolean }>(
    `SELECT status, is_online,
            coalesce(location_updated_at > now() - make_interval(secs => $2), false) AS fresh
       FROM helper_profiles WHERE user_id = $1`,
    [userId, config.helperLocationTtlSeconds],
  );
  const helper = profile.rows[0];
  if (!helper) throw notFound("Apply as a helper first.");
  if (helper.status !== "verified") throw forbidden("helper_not_verified", "Your helper profile is not verified yet.");
  if (!helper.is_online || !helper.fresh) throw conflict("not_online", "Go online and share your location to see nearby jobs.");

  const { rows } = await db.query<{
    id: string; code: string; kind: string; title: string; description: string | null; category: string;
    scheduled_for: Date | null; duration_min: number; helper_payout: number; item_budget: number; currency: string;
    expires_at: Date | null; created_at: Date; distance_m: number; items: { name: string; quantity: number }[] | null;
  }>(
    `SELECT j.id, j.code, j.kind, j.title, j.description, j.category, j.scheduled_for, j.duration_min,
            j.helper_payout, j.item_budget, j.currency, j.expires_at, j.created_at,
            ST_Distance(j.location, h.location) AS distance_m,
            (SELECT json_agg(json_build_object('name', ji.name, 'quantity', ji.quantity) ORDER BY ji.name)
               FROM job_items ji WHERE ji.job_id = j.id) AS items
       FROM jobs j
       JOIN helper_profiles h ON h.user_id = $1
      WHERE j.status = 'searching'
        AND j.customer_id <> $1
        AND (j.expires_at IS NULL OR j.expires_at > now())
        AND j.required_skills <@ h.skills
        AND ST_DWithin(j.location, h.location, $2)
        AND ST_DWithin(j.location, h.location, j.dispatch_radius_m)
      ORDER BY distance_m, j.created_at
      LIMIT 30`,
    [userId, config.dispatchRadiusM],
  );
  return {
    items: rows.map((row) => ({
      id: row.id,
      code: row.code,
      kind: row.kind,
      title: row.title,
      description: row.description,
      category: row.category,
      items: row.items ?? [],
      scheduledFor: row.scheduled_for?.toISOString() ?? null,
      durationMin: row.duration_min,
      distanceKm: Math.round(row.distance_m / 100) / 10,
      earnings: row.helper_payout,
      itemBudget: row.item_budget,
      currency: row.currency,
      expiresAt: row.expires_at?.toISOString() ?? null,
      createdAt: row.created_at.toISOString(),
    })),
  };
}

/** Verified, online helpers with a fresh location who could take this job, nearest first. */
export async function eligibleHelpersForJob(
  db: Queryable,
  jobId: string,
  locationTtlSeconds: number,
  excludeUserIds: string[] = [],
): Promise<string[]> {
  const { rows } = await db.query<{ user_id: string }>(
    `SELECT h.user_id
       FROM jobs j
       JOIN helper_profiles h ON h.status = 'verified' AND h.is_online
       JOIN users u ON u.id = h.user_id AND u.status = 'active'
      WHERE j.id = $1
        AND h.user_id <> j.customer_id
        AND NOT (h.user_id = ANY($3::uuid[]))
        AND h.location_updated_at > now() - make_interval(secs => $2)
        AND j.required_skills <@ h.skills
        AND ST_DWithin(h.location, j.location, j.dispatch_radius_m)
      ORDER BY ST_Distance(h.location, j.location)
      LIMIT 50`,
    [jobId, locationTtlSeconds, excludeUserIds],
  );
  return rows.map((row) => row.user_id);
}
