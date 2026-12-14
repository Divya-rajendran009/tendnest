import type { Queryable } from "./pool.ts";
import type { Skill } from "../lib/skills.ts";

type SeedService = {
  id: string;
  name: string;
  description: string;
  category: string;
  skill: Skill;
  durationMin: number;
  price: number; // paise
};

// Mirrors the catalogue shown in the web app (app/components/booking-app.tsx),
// with the same ids so the frontend can switch to the API without remapping.
export const seedServices: SeedService[] = [
  { id: "kitchen-reset", name: "Kitchen reset", description: "Counters, stovetop and sink, all fresh again.", category: "Kitchen", skill: "cleaning", durationMin: 60, price: 24900 },
  { id: "home-style-cooking", name: "Home-style cooking", description: "A simple meal prepared in your kitchen with your ingredients.", category: "Cooking", skill: "cooking", durationMin: 90, price: 34900 },
  { id: "dishes", name: "Dishes & tidy-up", description: "A clear sink and a calmer kitchen.", category: "Kitchen", skill: "cleaning", durationMin: 45, price: 17900 },
  { id: "floors", name: "Sweep & mop", description: "Floors in up to two rooms, taken care of.", category: "Cleaning", skill: "cleaning", durationMin: 60, price: 19900 },
  { id: "bathroom", name: "Bathroom refresh", description: "One bathroom, surfaces and fittings.", category: "Cleaning", skill: "cleaning", durationMin: 60, price: 27900 },
  { id: "laundry", name: "Fold & sort", description: "Fresh laundry folded and put in neat piles.", category: "Laundry", skill: "laundry", durationMin: 45, price: 16900 },
  { id: "laundry-wash", name: "Wash & dry", description: "Everyday clothes washed in your machine and hung to dry.", category: "Laundry", skill: "laundry", durationMin: 60, price: 24900 },
  { id: "home-reset", name: "Home reset", description: "A room-by-room refresh: tidy, dust and reset your space.", category: "Home reset", skill: "cleaning", durationMin: 90, price: 34900 },
  { id: "fridge", name: "Fridge tidy", description: "A simple wipe-down and shelf refresh.", category: "Kitchen", skill: "cleaning", durationMin: 60, price: 29900 },
  { id: "dusting", name: "Dust & detail", description: "Reachable shelves, tables and everyday surfaces.", category: "Cleaning", skill: "cleaning", durationMin: 45, price: 18900 },
  { id: "plumbing", name: "Plumbing repair", description: "Help with a dripping tap, slow drain or small leak.", category: "Repairs", skill: "plumbing", durationMin: 60, price: 44900 },
  { id: "electrical", name: "Electrical repair", description: "A local electrician for switches and small fittings.", category: "Repairs", skill: "electrical", durationMin: 60, price: 49900 },
  { id: "furniture-assembly", name: "Furniture assembly", description: "Put together shelves, tables and everyday furniture.", category: "Repairs", skill: "carpentry", durationMin: 90, price: 49900 },
];

// Example launch zones. Real zones are added by an admin (POST /v1/admin/zones).
export const seedZones = [
  { slug: "bengaluru", name: "Bengaluru", lat: 12.9716, lng: 77.5946, radiusM: 25_000 },
  { slug: "mumbai", name: "Mumbai", lat: 19.076, lng: 72.8777, radiusM: 25_000 },
  { slug: "delhi-ncr", name: "Delhi NCR", lat: 28.6139, lng: 77.209, radiusM: 35_000 },
  { slug: "chennai", name: "Chennai", lat: 13.0827, lng: 80.2707, radiusM: 25_000 },
  { slug: "hyderabad", name: "Hyderabad", lat: 17.385, lng: 78.4867, radiusM: 25_000 },
];

/** Idempotent: safe to run on every deploy. Updates prices and text, never deletes. */
export async function seedCatalog(db: Queryable): Promise<void> {
  for (const [index, s] of seedServices.entries()) {
    await db.query(
      `INSERT INTO services (id, name, description, category, skill, duration_min, price, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name, description = EXCLUDED.description, category = EXCLUDED.category,
         skill = EXCLUDED.skill, duration_min = EXCLUDED.duration_min, price = EXCLUDED.price,
         sort_order = EXCLUDED.sort_order`,
      [s.id, s.name, s.description, s.category, s.skill, s.durationMin, s.price, index],
    );
  }
}

/** Example zones for local development and tests. Existing zones are left unchanged. */
export async function seedDevZones(db: Queryable): Promise<void> {
  for (const z of seedZones) {
    await db.query(
      `INSERT INTO zones (slug, name, center, radius_m)
       VALUES ($1, $2, ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography, $5)
       ON CONFLICT (slug) DO NOTHING`,
      [z.slug, z.name, z.lng, z.lat, z.radiusM],
    );
  }
}
