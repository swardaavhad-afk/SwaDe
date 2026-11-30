import "server-only";
import { cleanPlaceQuery, parseNominatim, type PlaceResult } from "@/domain/geo/geocode";
import { publicEnv, serverEnv } from "@/lib/env";

/**
 * OpenStreetMap Nominatim place search (free, ODbL data). Its usage policy:
 * at most 1 request per second, an identifying User-Agent, cache results,
 * no bulk/autocomplete use. So: one request at a time per server instance,
 * results cached for a day, and lookups only on explicit search or when a
 * task's written location needs a point. Set NOMINATIM_URL to switch to a
 * self-hosted or commercial instance when traffic grows.
 *
 * Returns null when the service couldn't be reached (callers say so honestly),
 * [] when it answered with no match.
 */

const DEFAULT_URL = "https://nominatim.openstreetmap.org";
const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE = 1000;
const TIMEOUT_MS = 6000;
const MIN_GAP_MS = 1100;

const cache = new Map<string, { at: number; results: PlaceResult[] }>();
let queue: Promise<unknown> = Promise.resolve();
let lastCall = 0;

function throttled<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const wait = lastCall + MIN_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastCall = Date.now();
    return fn();
  });
  queue = run.catch(() => undefined);
  return run;
}

export async function searchPlaces(text: string, limit = 5): Promise<PlaceResult[] | null> {
  const q = cleanPlaceQuery(text);
  if (!q) return [];
  const key = `${limit}:${q.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.results;

  const env = serverEnv();
  const url = new URL("/search", env.NOMINATIM_URL ?? DEFAULT_URL);
  url.searchParams.set("q", q);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("countrycodes", "in");
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("accept-language", "en");
  if (env.NOMINATIM_EMAIL) url.searchParams.set("email", env.NOMINATIM_EMAIL);

  try {
    const results = await throttled(async () => {
      const res = await fetch(url, {
        headers: { "User-Agent": `SwaDe/1.0 (+${publicEnv.NEXT_PUBLIC_SITE_URL ?? "https://swade.app"})`, Accept: "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`status ${res.status}`);
      return parseNominatim(await res.json(), limit);
    });
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value!);
    cache.set(key, { at: Date.now(), results });
    return results;
  } catch (e) {
    // Never log the query (it's the user's location).
    console.error("[geocode] lookup failed", e instanceof Error ? e.message.slice(0, 40) : "error");
    return null;
  }
}
