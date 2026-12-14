import { Hono } from "hono";
import { z } from "zod";
import type { AppDeps, AppEnv } from "../../context.ts";
import { requireAuth } from "../../http/auth.ts";
import { notFound } from "../../http/errors.ts";
import { readJson } from "../../http/validate.ts";
import { SKILLS } from "../../lib/skills.ts";
import { latField, lngField } from "../catalog/routes.ts";
import { applyAsHelper, getHelperProfile, nearbyJobs, setPresence, updateLocation } from "./service.ts";

const presenceSchema = z
  .strictObject({ online: z.boolean(), lat: latField.optional(), lng: lngField.optional() })
  .refine((value) => !value.online || (value.lat !== undefined && value.lng !== undefined), {
    message: "Share your location (lat and lng) to go online.",
    path: ["lat"],
  });

export function helperRoutes(deps: AppDeps) {
  const app = new Hono<AppEnv>();
  const auth = requireAuth(deps);

  app.post("/helper/apply", auth, async (c) => {
    const body = await readJson(
      c,
      z.strictObject({ skills: z.array(z.enum(SKILLS)).min(1).max(SKILLS.length), bio: z.string().trim().max(500).optional() }),
    );
    return c.json(await applyAsHelper(deps, c.get("user").id, body), 201);
  });

  app.get("/helper/profile", auth, async (c) => {
    const profile = await getHelperProfile(deps.db, c.get("user").id);
    if (!profile) throw notFound("You haven't applied as a helper yet.");
    return c.json(profile);
  });

  app.post("/helper/presence", auth, async (c) => {
    const body = await readJson(c, presenceSchema);
    return c.json(await setPresence(deps, c.get("user").id, body));
  });

  app.post("/helper/location", auth, async (c) => {
    const body = await readJson(c, z.strictObject({ lat: latField, lng: lngField }));
    return c.json(await updateLocation(deps, c.get("user").id, body.lat, body.lng));
  });

  app.get("/helper/jobs/nearby", auth, async (c) => c.json(await nearbyJobs(deps, c.get("user").id)));

  return app;
}
