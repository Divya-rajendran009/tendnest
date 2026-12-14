// Keep in sync with the CHECK constraints in migrations/001_init.sql.
export const SKILLS = [
  "cleaning",
  "cooking",
  "laundry",
  "plumbing",
  "electrical",
  "carpentry",
  "errands",
  "roadside",
  "odd_jobs",
] as const;
export type Skill = (typeof SKILLS)[number];

/** Categories a customer can pick for an open "help nearby" request, and the skill a helper needs. */
export const HELP_CATEGORIES = {
  errand: "errands",
  roadside: "roadside",
  odd_job: "odd_jobs",
} as const satisfies Record<string, Skill>;
export type HelpCategory = keyof typeof HELP_CATEGORIES;
