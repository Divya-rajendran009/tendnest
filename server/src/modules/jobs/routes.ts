import { Hono, type Context } from "hono";
import { z } from "zod";
import type { AppDeps, AppEnv } from "../../context.ts";
import { requireAuth } from "../../http/auth.ts";
import { notFound } from "../../http/errors.ts";
import { readJson, readOptionalJson, readQuery } from "../../http/validate.ts";
import { HELP_CATEGORIES, type HelpCategory } from "../../lib/skills.ts";
import { latField, lngField } from "../catalog/routes.ts";
import {
  acceptJob,
  cancelJob,
  completeJob,
  createBooking,
  createHelpRequest,
  getJobForUser,
  listJobs,
  markArrived,
  payForJob,
  raiseOffer,
  releaseJob,
  reviewJob,
  startJob,
} from "./service.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Money is always an integer number of paise (₹1 = 100).
const MAX_OFFER = 5_000_000; // ₹50,000
const MAX_ITEM_BUDGET = 2_000_000; // ₹20,000

const addressFields = {
  address: z.string().trim().min(8, "Add the flat, building and street.").max(300),
  lat: latField,
  lng: lngField,
};

const bookingSchema = z
  .strictObject({
    items: z
      .array(z.strictObject({ serviceId: z.string().min(1).max(60), quantity: z.number().int().min(1).max(5) }))
      .min(1, "Add at least one service.")
      .max(10),
    when: z.enum(["now", "scheduled"]),
    scheduledFor: z.iso.datetime({ offset: true }).optional(),
    notes: z.string().max(1000).optional(),
    ...addressFields,
  })
  .refine((value) => new Set(value.items.map((item) => item.serviceId)).size === value.items.length, {
    message: "Each service can appear only once; use quantity instead.",
    path: ["items"],
  })
  .refine((value) => (value.when === "scheduled") === (value.scheduledFor !== undefined), {
    message: "scheduledFor is required for scheduled bookings and not allowed for 'now'.",
    path: ["scheduledFor"],
  });

const helpCategories = Object.keys(HELP_CATEGORIES) as [HelpCategory, ...HelpCategory[]];
const helpRequestSchema = z.strictObject({
  category: z.enum(helpCategories),
  title: z.string().trim().min(5, "Describe what you need in a few words.").max(80),
  description: z.string().max(1000).optional(),
  offer: z.number().int().positive().max(MAX_OFFER),
  itemBudget: z.number().int().min(0).max(MAX_ITEM_BUDGET).default(0),
  estimatedMinutes: z.number().int().min(15).max(480).default(60),
  ...addressFields,
});

function jobId(c: Context<AppEnv>): string {
  const id = c.req.param("id") ?? "";
  if (!UUID.test(id)) throw notFound("Job not found.");
  return id.toLowerCase();
}

export function jobRoutes(deps: AppDeps) {
  const app = new Hono<AppEnv>();
  const auth = requireAuth(deps);

  // Customer
  app.post("/bookings", auth, async (c) => {
    const body = await readJson(c, bookingSchema);
    return c.json(await createBooking(deps, c.get("user").id, body), 201);
  });

  app.post("/help-requests", auth, async (c) => {
    const body = await readJson(c, helpRequestSchema);
    return c.json(await createHelpRequest(deps, c.get("user").id, body), 201);
  });

  app.get("/jobs", auth, async (c) => {
    const query = readQuery(c, z.object({ as: z.enum(["customer", "helper"]).default("customer") }));
    return c.json(await listJobs(deps, c.get("user").id, query.as));
  });

  app.get("/jobs/:id", auth, async (c) => c.json(await getJobForUser(deps, c.get("user"), jobId(c))));

  app.post("/jobs/:id/pay", auth, async (c) => c.json(await payForJob(deps, c.get("user").id, jobId(c))));

  app.post("/jobs/:id/raise-offer", auth, async (c) => {
    const id = jobId(c);
    const body = await readJson(c, z.strictObject({ offer: z.number().int().positive().max(MAX_OFFER) }));
    return c.json(await raiseOffer(deps, c.get("user").id, id, body.offer));
  });

  app.post("/jobs/:id/cancel", auth, async (c) => {
    const id = jobId(c);
    const body = await readOptionalJson(c, z.strictObject({ reason: z.string().trim().max(300).optional() }));
    return c.json(await cancelJob(deps, c.get("user").id, id, body.reason || undefined));
  });

  app.post("/jobs/:id/review", auth, async (c) => {
    const id = jobId(c);
    const body = await readJson(c, z.strictObject({ rating: z.number().int().min(1).max(5), comment: z.string().max(500).optional() }));
    return c.json(await reviewJob(deps, c.get("user").id, id, body), 201);
  });

  // Helper
  app.post("/jobs/:id/accept", auth, async (c) => c.json(await acceptJob(deps, c.get("user").id, jobId(c))));
  app.post("/jobs/:id/release", auth, async (c) => c.json(await releaseJob(deps, c.get("user").id, jobId(c))));
  app.post("/jobs/:id/arrived", auth, async (c) => c.json(await markArrived(deps, c.get("user").id, jobId(c))));

  app.post("/jobs/:id/start", auth, async (c) => {
    const id = jobId(c);
    const body = await readJson(c, z.strictObject({ code: z.string().regex(/^[0-9]{4}$/, "Enter the 4-digit code.") }));
    return c.json(await startJob(deps, c.get("user").id, id, body.code));
  });

  app.post("/jobs/:id/complete", auth, async (c) => {
    const id = jobId(c);
    const body = await readOptionalJson(c, z.strictObject({ itemCost: z.number().int().min(0).max(MAX_ITEM_BUDGET).optional() }));
    return c.json(await completeJob(deps, c.get("user").id, id, body.itemCost));
  });

  return app;
}
