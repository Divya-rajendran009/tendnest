import { Hono } from "hono";
import { z } from "zod";
import type { AppDeps, AppEnv } from "../../context.ts";
import { readQuery } from "../../http/validate.ts";
import { HELP_CATEGORIES } from "../../lib/skills.ts";
import { findZone } from "./service.ts";

export const latField = z.coerce.number().min(-90).max(90);
export const lngField = z.coerce.number().min(-180).max(180);

export function catalogRoutes(deps: AppDeps) {
  const app = new Hono<AppEnv>();

  app.get("/services", async (c) => {
    const { rows } = await deps.db.query<{
      id: string; name: string; description: string; category: string; skill: string; duration_min: number; price: number; currency: string;
    }>(
      `SELECT id, name, description, category, skill, duration_min, price, currency
         FROM services WHERE active ORDER BY sort_order, id`,
    );
    return c.json({
      items: rows.map((row) => ({
        id: row.id,
        name: row.name,
        description: row.description,
        category: row.category,
        skill: row.skill,
        durationMin: row.duration_min,
        price: row.price,
        currency: row.currency,
      })),
      helpCategories: Object.keys(HELP_CATEGORIES),
    });
  });

  /** Everything the app needs at start-up: fee rules for price estimates, live areas, and whether this is a test setup. */
  app.get("/config", async (c) => {
    const { rows } = await deps.db.query<{
      slug: string; name: string; lat: number; lng: number; radius_m: number; currency: string; min_help_offer: number;
    }>(
      `SELECT slug, name, ST_Y(center::geometry) AS lat, ST_X(center::geometry) AS lng, radius_m, currency, min_help_offer
         FROM zones WHERE active ORDER BY name`,
    );
    const { config } = deps;
    return c.json({
      fees: {
        bookingCareFee: config.bookingCareFee,
        platformFeePercent: config.platformFeePercent,
        minPlatformFee: config.minPlatformFee,
        helperSharePercent: config.helperSharePercent,
      },
      allowFuelErrands: config.allowFuelErrands,
      // True while login codes are shown on screen and payments are simulated. Never true in production.
      testMode: !config.isProduction && (deps.sms.exposesCodes || deps.payments.name === "dev"),
      zones: rows.map((row) => ({
        slug: row.slug,
        name: row.name,
        lat: row.lat,
        lng: row.lng,
        radiusKm: row.radius_m / 1000,
        currency: row.currency,
        minHelpOffer: row.min_help_offer,
      })),
    });
  });

  app.get("/zones/lookup", async (c) => {
    const query = readQuery(c, z.object({ lat: latField, lng: lngField }));
    const zone = await findZone(deps.db, query.lat, query.lng);
    return c.json({ available: zone !== null, zone });
  });

  return app;
}
