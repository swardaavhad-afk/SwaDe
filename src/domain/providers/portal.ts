import { providerInputSchema, withBase } from "./schemas";

/**
 * Phase 11: provider portal. Pure rules for a provider managing their own
 * listing. Persistence: src/server/providers/portal.ts.
 *
 * - Business name and phone number aren't self-editable: they identify the
 *   business to customers who already received quotes, and the phone is the
 *   verified contact SwaDe uses. Changes go through the SwaDe team.
 * - Adding a new service or area while listed is saved but flagged for the
 *   team's review (the listing stays live).
 * - A provider can pause their own listing and resume it, but can't undo a
 *   listing decision made by the SwaDe team.
 */

export const providerProfileSchema = providerInputSchema.omit({ businessName: true, phone: true, consent: true }).transform(withBase);
export type ProviderProfileInput = ReturnType<typeof providerProfileSchema.parse>;

/** Fields shown and compared on the profile (one place for labels). */
export const PROFILE_FIELD_LABELS = {
  contact_name: "contact person",
  email: "email",
  description: "what you offer",
  service_details: "charges",
  languages: "languages",
  years_in_business: "years in business",
  working_hours: "working hours",
  base_location: "base location",
  service_radius_km: "travel distance",
  accepts_scheduling: "scheduled requests",
  categories: "services",
  subcategories: "specialities",
  areas: "areas",
} as const;
export type ProfileField = keyof typeof PROFILE_FIELD_LABELS;

export interface ProfileSnapshot {
  contact_name: string | null;
  email: string | null;
  description: string | null;
  service_details: string | null;
  languages: string[];
  years_in_business: number | null;
  working_hours: string | null;
  base_location: { lat: number; lng: number } | null;
  service_radius_km: number | null;
  accepts_scheduling: boolean;
  categories: string[];
  subcategories: string[];
  areas: string[];
}

const same = (a: unknown, b: unknown): boolean => {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && [...a].sort().join("|") === [...b].sort().join("|");
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
};

/** Which fields changed, plus what was added or removed in the lists that matter for review. */
export function profileDiff(before: ProfileSnapshot, after: ProfileSnapshot) {
  const fields = (Object.keys(PROFILE_FIELD_LABELS) as ProfileField[]).filter((k) => !same(before[k], after[k]));
  const added = (k: "categories" | "areas") => after[k].filter((x) => !before[k].includes(x));
  const removed = (k: "categories" | "areas") => before[k].filter((x) => !after[k].includes(x));
  return {
    fields,
    addedCategories: added("categories"),
    removedCategories: removed("categories"),
    addedAreas: added("areas"),
    removedAreas: removed("areas"),
  };
}

/** New services or areas while listed need a second look from the team (the listing stays live). */
export function needsReview(listingStatus: string, diff: ReturnType<typeof profileDiff>): boolean {
  return listingStatus === "listed" && (diff.addedCategories.length > 0 || diff.addedAreas.length > 0);
}

/**
 * A provider may resume only a pause they made themselves: the most recent
 * listing change must be their own pause, not a SwaDe team decision.
 */
export function canResumeListing(listingStatus: string, events: { type: string; actor_role: string; created_at: string }[]): boolean {
  if (listingStatus !== "unlisted") return false;
  const listing = events.filter((e) => e.type.startsWith("listing_")).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const last = listing.at(-1);
  return Boolean(last && last.type === "listing_paused_by_provider" && last.actor_role === "provider");
}

/** A review is outstanding while the latest "review needed" is newer than the team's latest review. */
export function reviewOutstanding(events: { type: string; created_at: string }[]): boolean {
  const last = (type: string) => events.filter((e) => e.type === type).map((e) => e.created_at).sort().at(-1) ?? null;
  const needed = last("profile_review_needed");
  const reviewed = last("profile_reviewed");
  return Boolean(needed && (!reviewed || needed > reviewed));
}
