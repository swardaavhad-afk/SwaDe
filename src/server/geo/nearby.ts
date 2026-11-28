import "server-only";
import type { LatLng, LiveAvailability, NearbyEntry } from "@/domain/geo/nearby";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Nearby provider search via search_nearby_providers() (security definer,
 * granted to signed-in users). The function never returns provider
 * coordinates: only rounded distance and a ~1 km approximate position.
 */
/** Current availability for the task's location (null if it couldn't be read). */
export async function loadLiveAvailability(categoryId: string, point: LatLng, maxRadiusKm: number): Promise<LiveAvailability | null> {
  const entries = await loadNearby(categoryId, point, maxRadiusKm, { failAsNull: true });
  if (!entries) return null;
  return Object.fromEntries(
    entries.map((e) => [e.id, { availability: e.availability, availableUntil: e.availableUntil, availabilityConfirmedBy: e.availabilityConfirmedBy }]),
  );
}

export async function loadNearby(categoryId: string, point: LatLng, maxRadiusKm: number, opts: { failAsNull: true }): Promise<NearbyEntry[] | null>;
export async function loadNearby(categoryId: string, point: LatLng, maxRadiusKm: number): Promise<NearbyEntry[]>;
export async function loadNearby(
  categoryId: string,
  point: LatLng,
  maxRadiusKm: number,
  opts?: { failAsNull: true },
): Promise<NearbyEntry[] | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("search_nearby_providers", {
    p_category: categoryId,
    p_lat: point.lat,
    p_lng: point.lng,
    p_radius_km: maxRadiusKm,
  });
  if (error) {
    if (error.code !== "PGRST202" && error.code !== "42883") console.error("[nearby] search failed", error.code);
    return opts?.failAsNull ? null : [];
  }
  return (data ?? []).map((r) => ({
    id: r.provider_id,
    businessName: r.business_name,
    description: r.description,
    source: r.source,
    verificationStatus: r.verification_status,
    listedAt: r.listed_at,
    serviceDetails: r.service_details,
    subcategories: r.subcategories ?? [],
    languages: r.languages ?? [],
    yearsInBusiness: r.years_in_business,
    workingHours: r.working_hours,
    distanceKm: r.distance_km === null ? null : Number(r.distance_km),
    approxLat: r.approx_lat === null ? null : Number(r.approx_lat),
    approxLng: r.approx_lng === null ? null : Number(r.approx_lng),
    availability: r.availability,
    availableUntil: r.available_until,
    availabilityConfirmedAt: r.availability_confirmed_at,
    availabilityConfirmedBy: r.availability_confirmed_by,
    matchType: r.match_type,
    areaLabel: r.area_label,
    // Not collected yet (Phase 8+/14): neutral in ranking.
    responseRate: null,
    feedbackScore: null,
  }));
}
