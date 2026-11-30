"use server";

import { z } from "zod";
import type { PlaceResult } from "@/domain/geo/geocode";
import { getSessionUser } from "@/server/auth/dal";
import { rateLimit } from "@/server/api/rate-limit";
import { searchPlaces } from "./geocode";

export type PlaceSearchState = { ok: true; results: PlaceResult[] } | { ok: false; message: string };

const querySchema = z.string().trim().min(3, "Type at least 3 letters.").max(120);

/**
 * Look up a place in India on OpenStreetMap (signed-in users only, rate-limited:
 * the public service allows about one lookup per second for all of SwaDe).
 */
export async function searchPlacesAction(query: string): Promise<PlaceSearchState> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: "Sign in to search for a place." };
  const q = querySchema.safeParse(query);
  if (!q.success) return { ok: false, message: q.error.issues[0]?.message ?? "Type a place name." };
  try {
    rateLimit(user.id, "place-search", 10, 60_000);
  } catch {
    return { ok: false, message: "Too many searches. Please wait a minute and try again." };
  }
  const results = await searchPlaces(q.data, 5);
  if (results === null) return { ok: false, message: "Place search isn't reachable right now. Pick the spot on the map instead." };
  if (results.length === 0) return { ok: false, message: "No place found with that name in India. Try adding the city, or pick it on the map." };
  return { ok: true, results };
}
