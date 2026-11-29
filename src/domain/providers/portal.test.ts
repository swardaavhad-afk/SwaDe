import { describe, expect, it } from "vitest";
import { canResumeListing, needsReview, profileDiff, providerProfileSchema, reviewOutstanding, type ProfileSnapshot } from "./portal";

const base: ProfileSnapshot = {
  contact_name: "Ravi",
  email: null,
  description: "Leak repairs",
  service_details: "Visit ₹200",
  languages: ["Marathi", "Hindi"],
  years_in_business: 5,
  working_hours: "9–7",
  base_location: { lat: 20.03, lng: 73.82 },
  service_radius_km: 5,
  accepts_scheduling: true,
  categories: ["plumbing"],
  subcategories: [],
  areas: ["a1"],
};

describe("profile changes", () => {
  it("lists only the fields that changed (order of lists doesn't matter)", () => {
    expect(profileDiff(base, { ...base, languages: ["Hindi", "Marathi"] }).fields).toEqual([]);
    const d = profileDiff(base, { ...base, description: "Leaks and taps", service_radius_km: 8 });
    expect(d.fields).toEqual(["description", "service_radius_km"]);
  });
  it("tracks added and removed services and areas", () => {
    const d = profileDiff(base, { ...base, categories: ["electrical"], areas: ["a1", "a2"] });
    expect(d).toMatchObject({ addedCategories: ["electrical"], removedCategories: ["plumbing"], addedAreas: ["a2"], removedAreas: [] });
  });
  it("new services or areas need review only while listed; removals and edits don't", () => {
    const added = profileDiff(base, { ...base, categories: ["plumbing", "electrical"] });
    expect(needsReview("listed", added)).toBe(true);
    expect(needsReview("pending", added)).toBe(false); // pending registrations are reviewed anyway
    expect(needsReview("listed", profileDiff(base, { ...base, categories: [] }))).toBe(false);
    expect(needsReview("listed", profileDiff(base, { ...base, description: "x" }))).toBe(false);
  });
});

describe("pause and resume", () => {
  const ev = (type: string, actor_role: string, created_at: string) => ({ type, actor_role, created_at });
  it("a provider can resume their own pause", () => {
    expect(canResumeListing("unlisted", [ev("listing_listed", "operator", "2026-11-01"), ev("listing_paused_by_provider", "provider", "2026-11-02")])).toBe(true);
  });
  it("but not a SwaDe team decision, even after an earlier own pause", () => {
    expect(canResumeListing("unlisted", [ev("listing_paused_by_provider", "provider", "2026-11-02"), ev("listing_unlisted", "admin", "2026-11-03")])).toBe(false);
    expect(canResumeListing("unlisted", [ev("listing_unlisted", "operator", "2026-11-03")])).toBe(false);
  });
  it("only an unlisted business can resume", () => {
    expect(canResumeListing("listed", [ev("listing_paused_by_provider", "provider", "2026-11-02")])).toBe(false);
    expect(canResumeListing("rejected", [ev("listing_paused_by_provider", "provider", "2026-11-02")])).toBe(false);
  });
  it("a forged pause by someone else doesn't count", () => {
    expect(canResumeListing("unlisted", [ev("listing_paused_by_provider", "operator", "2026-11-02")])).toBe(false);
  });
});

describe("review status", () => {
  it("is outstanding until the team records a later review", () => {
    expect(reviewOutstanding([{ type: "profile_review_needed", created_at: "2026-11-02" }])).toBe(true);
    expect(reviewOutstanding([{ type: "profile_review_needed", created_at: "2026-11-02" }, { type: "profile_reviewed", created_at: "2026-11-03" }])).toBe(false);
    expect(reviewOutstanding([{ type: "profile_reviewed", created_at: "2026-11-03" }, { type: "profile_review_needed", created_at: "2026-11-04" }])).toBe(true);
    expect(reviewOutstanding([])).toBe(false);
  });
});

describe("profile form validation", () => {
  const ok = { categories: ["plumbing"], areaSlugs: ["nashik-amrutdham"], serviceRadiusKm: "6", languages: "Marathi, Hindi" };
  it("doesn't accept business name, phone or consent (they aren't self-editable)", () => {
    const r = providerProfileSchema.parse({ ...ok, businessName: "Renamed", phone: "9999999999" });
    expect(r).not.toHaveProperty("businessName");
    expect(r).not.toHaveProperty("phone");
    expect(r.languages).toEqual(["Marathi", "Hindi"]);
    expect(r.serviceRadiusKm).toBe(6);
  });
  it("still needs a service and an area, and a valid base pin", () => {
    expect(providerProfileSchema.safeParse({ ...ok, categories: [] }).success).toBe(false);
    expect(providerProfileSchema.safeParse({ ...ok, areaSlugs: [] }).success).toBe(false);
    expect(providerProfileSchema.safeParse({ ...ok, baseLat: "20.03", baseLng: "" }).success).toBe(false);
    expect(providerProfileSchema.parse({ ...ok, baseLat: "20.034567", baseLng: "73.820691" }).base).toEqual({ lat: 20.03457, lng: 73.82069 });
  });
});
