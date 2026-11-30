import { z } from "zod";
import { redactForAi } from "@/domain/ai/redact";
import { roundPoint, type LatLng } from "./nearby";

/**
 * Place search (OpenStreetMap Nominatim): turning "Andheri West, Mumbai" into an
 * approximate point so SwaDe can search by distance anywhere in India.
 *
 * Only the place description leaves SwaDe: contact details, ID numbers and
 * house/flat-level parts are removed first (a locality is enough to find
 * nearby providers). Results are rounded like every other stored point.
 */

export interface PlaceResult extends LatLng {
  label: string;
}

/** Address parts that identify a doorstep, not an area. Removed before lookup. */
const DOORSTEP =
  /\b(?:flat|house|h\.?\s?no|plot|room|door|apt|apartment|bldg|building|wing|floor|block)\b\.?\s*(?:no\.?|number)?\s*[:#-]?\s*[\w/-]*\s*,?/gi;

export const MIN_QUERY = 3;
export const MAX_QUERY = 120;

/** The text actually sent to the geocoder, or null if nothing useful is left. */
export function cleanPlaceQuery(text: string | null | undefined): string | null {
  if (!text) return null;
  const out = redactForAi(text)
    .replace(/\[[a-z ]+removed\]/gi, " ")
    .replace(/\(approximate\)/gi, " ")
    .replace(DOORSTEP, " ")
    .replace(/\s*,\s*(?=,|$)/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s,]+|[\s,]+$/g, "")
    .slice(0, MAX_QUERY)
    .trim();
  return out.length >= MIN_QUERY && /[a-z]/i.test(out) ? out : null;
}

/** Labels SwaDe writes itself for a device/map point: there's no place name to look up. */
export function isGeneratedLabel(text: string): boolean {
  return /^(my current location|location pinned on the map)/i.test(text.trim());
}

const nominatimItem = z.object({
  lat: z.coerce.number(),
  lon: z.coerce.number(),
  display_name: z.string().min(1),
});

/** Parses Nominatim's JSON (format=jsonv2). Invalid items are dropped, never guessed. */
export function parseNominatim(json: unknown, limit = 5): PlaceResult[] {
  if (!Array.isArray(json)) return [];
  const out: PlaceResult[] = [];
  for (const raw of json) {
    const r = nominatimItem.safeParse(raw);
    if (!r.success) continue;
    const { lat, lon, display_name } = r.data;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const p = roundPoint({ lat, lng: lon });
    // Short label: the first few parts ("Andheri West, Mumbai, Maharashtra"), no postcode/country noise.
    const parts = display_name
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s && s !== "India" && !/^\d{6}$/.test(s));
    const label = parts.slice(0, 4).join(", ");
    if (out.some((o) => o.label === label)) continue;
    out.push({ ...p, label });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * The lookups to try, in order. A bare locality is ambiguous across India
 * ("Amrutdham" is also an apartment block near Kalyan), so a single place name
 * without a city gets the user's saved city added first; the plain text is the
 * fallback. Text that already has several parts ("Baner, Pune") is used as given.
 */
export function placeQueries(location: string, savedCity: string | null | undefined): string[] {
  const q = cleanPlaceQuery(location);
  if (!q) return [];
  const city = savedCity?.trim();
  const norm = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
  if (!city || q.includes(",") || norm(q).includes(norm(city))) return [q];
  const withCity = cleanPlaceQuery(`${q}, ${city}`);
  return withCity && withCity !== q ? [withCity, q] : [q];
}
