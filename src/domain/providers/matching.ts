/**
 * Matching a task's location to providers' service areas, and turning matches
 * into a comparison. Pure functions over real directory records only: nothing
 * is estimated or invented. Unknown values are shown as unknown.
 */

export interface AreaRef {
  slug: string;
  locality: string;
  city: string;
}

export interface DirectoryEntry {
  id: string;
  businessName: string;
  description: string | null;
  source: string;
  verificationStatus: string;
  listedAt: string | null;
  serviceDetails: string | null;
  areas: AreaRef[];
  /** Provider-stated profile details (optional). */
  subcategories?: string[];
  languages?: string[];
  yearsInBusiness?: number | null;
  workingHours?: string | null;
}

export type MatchLevel = "locality" | "city";

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function containsWord(haystack: string, needle: string): boolean {
  const h = ` ${norm(haystack)} `;
  const n = norm(needle);
  return n.length > 0 && h.includes(` ${n} `);
}

/** How well a free-text location matches an area: locality beats city. */
export function matchArea(location: string, area: AreaRef): MatchLevel | null {
  if (containsWord(location, area.locality)) return "locality";
  if (containsWord(location, area.city)) return "city";
  return null;
}

export interface ProviderMatch {
  provider: DirectoryEntry;
  level: MatchLevel;
  matchedArea: AreaRef;
}

/** Providers serving the location, best match first, then by listing date (stable, not a rating). */
export function rankProviders(location: string, entries: DirectoryEntry[]): ProviderMatch[] {
  const out: ProviderMatch[] = [];
  for (const p of entries) {
    let best: { level: MatchLevel; area: AreaRef } | null = null;
    for (const a of p.areas) {
      const level = matchArea(location, a);
      if (level === "locality") {
        best = { level, area: a };
        break;
      }
      if (level === "city" && !best) best = { level, area: a };
    }
    if (best) out.push({ provider: p, level: best.level, matchedArea: best.area });
  }
  return out.sort((x, y) => {
    if (x.level !== y.level) return x.level === "locality" ? -1 : 1;
    return (x.provider.listedAt ?? "").localeCompare(y.provider.listedAt ?? "");
  });
}

/** Whether SwaDe covers the location at all (any active area matches). */
export function coverageFor(location: string, areas: AreaRef[]): MatchLevel | null {
  let best: MatchLevel | null = null;
  for (const a of areas) {
    const level = matchArea(location, a);
    if (level === "locality") return "locality";
    if (level === "city") best = "city";
  }
  return best;
}

export interface ComparisonRow {
  providerId: string;
  name: string;
  serves: string;
  match: string;
  offer: string;
  price: string;
  verification: string;
  ratings: string;
  source: string;
  specialities: string;
  hours: string;
  experience: string;
  languages: string;
  /** Proximity mode only. */
  availability?: string;
  /** Raw values so the label is recomputed when shown (a snapshot must not keep saying "now"). */
  availabilityRaw?: {
    availability: "available_now" | "scheduling" | "service_area";
    availableUntil: string | null;
    availabilityConfirmedBy: "provider" | "staff" | null;
  };
  approx?: { lat: number; lng: number } | null;
}

const VERIFICATION_COPY: Record<string, string> = {
  unverified: "Not verified yet",
  submitted: "Verification submitted, not checked yet",
};

export function buildComparison(matches: ProviderMatch[], sourceLabels: Record<string, string>): ComparisonRow[] {
  return matches.map((m) => ({
    providerId: m.provider.id,
    name: m.provider.businessName,
    serves: m.provider.areas.map((a) => `${a.locality}, ${a.city}`).join("; "),
    match: m.level === "locality" ? `Serves ${m.matchedArea.locality}` : `Serves ${m.matchedArea.city} (not confirmed for your locality)`,
    offer: m.provider.description ?? "Not stated",
    // Only what the provider stated; SwaDe never estimates prices.
    price: m.provider.serviceDetails ? `Provider says: ${m.provider.serviceDetails}` : "Not stated: ask for a quote",
    verification: VERIFICATION_COPY[m.provider.verificationStatus] ?? "Not verified yet",
    ratings: "No ratings yet",
    source: sourceLabels[m.provider.source] ?? "Source recorded by SwaDe",
    specialities: m.provider.subcategories?.length ? m.provider.subcategories.join(", ") : "Not stated",
    // Provider-stated, not live availability.
    hours: m.provider.workingHours ? `Provider says: ${m.provider.workingHours}` : "Not stated",
    experience:
      m.provider.yearsInBusiness === null || m.provider.yearsInBusiness === undefined
        ? "Not stated"
        : `Provider says: ${m.provider.yearsInBusiness} year${m.provider.yearsInBusiness === 1 ? "" : "s"}`,
    languages: m.provider.languages?.length ? m.provider.languages.join(", ") : "Not stated",
  }));
}
