/**
 * Proximity discovery: pure logic over results from search_nearby_providers().
 *
 * - Coordinates are rounded before they're stored or sent anywhere.
 * - Search widens step by step until there are enough options.
 * - Ranking is NOT proximity alone: availability, verification, distance, and
 *   (once real data exists) response reliability and customer feedback.
 *   Signals with no data score neutral; nothing is invented.
 */

export interface LatLng {
  lat: number;
  lng: number;
}

/** 3 decimals ≈ 110 m: precise enough to match providers, not a doorstep. */
export function roundPoint(p: LatLng, decimals = 3): LatLng {
  const f = 10 ** decimals;
  return { lat: Math.round(p.lat * f) / f, lng: Math.round(p.lng * f) / f };
}

export function isValidPoint(p: Partial<LatLng> | null | undefined): p is LatLng {
  return (
    !!p &&
    typeof p.lat === "number" &&
    typeof p.lng === "number" &&
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lng) &&
    Math.abs(p.lat) <= 90 &&
    Math.abs(p.lng) <= 180
  );
}

export type Availability = "available_now" | "scheduling" | "service_area";

export interface NearbyEntry {
  id: string;
  businessName: string;
  description: string | null;
  source: string;
  verificationStatus: string;
  listedAt: string | null;
  serviceDetails: string | null;
  subcategories: string[];
  languages: string[];
  yearsInBusiness: number | null;
  workingHours: string | null;
  /** null for area-based matches (provider has no base location). */
  distanceKm: number | null;
  approxLat: number | null;
  approxLng: number | null;
  availability: Availability;
  availableUntil: string | null;
  availabilityConfirmedAt: string | null;
  availabilityConfirmedBy: "provider" | "staff" | null;
  matchType: "distance" | "area";
  areaLabel: string | null;
  /** Not collected yet: neutral until real data exists. */
  responseRate?: number | null;
  feedbackScore?: number | null;
}

export const RADIUS_STEPS_KM = [3, 6, 12, 25] as const;
export const DEFAULT_MAX_RADIUS_KM = 25;
export const WIDER_RADIUS_KM = 50;
export const ENOUGH_OPTIONS = 3;

function withinRadius(e: NearbyEntry, r: number): boolean {
  // Area-based matches cover the point by definition (the area's radius).
  return e.distanceKm === null ? true : e.distanceKm <= r;
}

/** Smallest step (up to maxRadius) that yields enough options; else maxRadius. */
export function chooseRadius(entries: NearbyEntry[], maxRadiusKm: number = DEFAULT_MAX_RADIUS_KM): number {
  const steps = [...RADIUS_STEPS_KM.filter((r) => r < maxRadiusKm), maxRadiusKm];
  for (const r of steps) {
    if (entries.filter((e) => withinRadius(e, r)).length >= ENOUGH_OPTIONS) return r;
  }
  return maxRadiusKm;
}

/** Transparent score (0–100). Documented in ARCHITECTURE § Matching. */
export function scoreEntry(e: NearbyEntry, radiusKm: number): number {
  const availability = e.availability === "available_now" ? 30 : e.availability === "scheduling" ? 15 : 5;
  const verification = e.verificationStatus === "verified" ? 15 : 0;
  // Distance: up to 35 points, decaying linearly to 0 at the search radius; area matches get a middle value.
  const distance = e.distanceKm === null ? 15 : Math.max(0, 35 * (1 - e.distanceKm / Math.max(radiusKm, 0.5)));
  // Not collected yet → neutral (0). Will use real response/feedback data when it exists.
  const reliability = typeof e.responseRate === "number" ? 10 * Math.min(Math.max(e.responseRate, 0), 1) : 0;
  const feedback = typeof e.feedbackScore === "number" ? 10 * Math.min(Math.max(e.feedbackScore, 0), 1) : 0;
  return Math.round((availability + verification + distance + reliability + feedback) * 10) / 10;
}

export function rankNearby(entries: NearbyEntry[], radiusKm: number): NearbyEntry[] {
  return entries
    .filter((e) => withinRadius(e, radiusKm))
    .map((e) => ({ e, s: scoreEntry(e, radiusKm) }))
    .sort((a, b) => b.s - a.s || (a.e.distanceKm ?? 999) - (b.e.distanceKm ?? 999) || (a.e.listedAt ?? "").localeCompare(b.e.listedAt ?? ""))
    .map((x) => x.e);
}

/** Honest availability wording. "Available now" only with a live, explicit confirmation. */
export function availabilityLabel(e: Pick<NearbyEntry, "availability" | "availableUntil" | "availabilityConfirmedBy">, now: Date = new Date()): string {
  if (e.availability === "available_now" && e.availableUntil && new Date(e.availableUntil) > now) {
    const until = new Date(e.availableUntil).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
    const who = e.availabilityConfirmedBy === "staff" ? "confirmed to SwaDe by the provider" : "confirmed by the provider";
    return `Available now until ${until} (${who})`;
  }
  // A confirmation that has since expired says nothing about now (and we don't
  // know from the snapshot whether they take scheduled requests).
  if (e.availability === "available_now") return "Availability not confirmed right now";
  if (e.availability === "scheduling") return "Accepts scheduled requests (provider-stated)";
  return "Serves this area: availability not confirmed";
}

export function distanceLabel(e: Pick<NearbyEntry, "distanceKm" | "areaLabel">): string {
  if (e.distanceKm === null) return e.areaLabel ? `Serves ${e.areaLabel}` : "Serves your area";
  if (e.distanceKm < 1) return "Under 1 km away";
  return `About ${e.distanceKm.toFixed(1)} km away`;
}

export type AvailabilityFields = Pick<NearbyEntry, "availability" | "availableUntil" | "availabilityConfirmedBy">;
/** Current availability by provider id, read when the page is shown. */
export type LiveAvailability = Record<string, AvailabilityFields>;

/**
 * Stored search results are snapshots. Overlay the provider's current
 * availability so a confirmation that was withdrawn (or a provider no longer
 * found) is never shown as "available now".
 */
export function withLiveAvailability<T extends AvailabilityFields>(e: T, id: string, live?: LiveAvailability | null): T {
  if (!live) return e;
  const now = live[id];
  if (now) return { ...e, ...now };
  return e.availability === "available_now" ? { ...e, availability: "service_area", availableUntil: null, availabilityConfirmedBy: null } : e;
}
