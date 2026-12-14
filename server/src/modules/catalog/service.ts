import type { Queryable } from "../../db/pool.ts";

export type Zone = {
  id: string;
  slug: string;
  name: string;
  currency: string;
  timezone: string;
  minHelpOffer: number;
};

/** The nearest active zone that covers the point, or null if we don't operate there yet. */
export async function findZone(db: Queryable, lat: number, lng: number): Promise<Zone | null> {
  const { rows } = await db.query<{ id: string; slug: string; name: string; currency: string; timezone: string; min_help_offer: number }>(
    `SELECT id, slug, name, currency, timezone, min_help_offer
       FROM zones
      WHERE active AND ST_DWithin(center, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography, radius_m)
      ORDER BY ST_Distance(center, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography)
      LIMIT 1`,
    [lat, lng],
  );
  const row = rows[0];
  return row
    ? { id: row.id, slug: row.slug, name: row.name, currency: row.currency, timezone: row.timezone, minHelpOffer: row.min_help_offer }
    : null;
}
