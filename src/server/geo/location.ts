import "server-only";
import { isValidPoint, roundPoint, WIDER_RADIUS_KM, type LatLng } from "@/domain/geo/nearby";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { refreshDiscovery } from "@/server/plans/service";
import { systemWriter } from "@/server/system/admin-client";
import { saveRequirements } from "@/server/tasks/requirements";
import { EMPTY_REQUIREMENTS } from "@/domain/ai/turn-schema";
import { cleanPlaceQuery, isGeneratedLabel, placeQueries } from "@/domain/geo/geocode";
import { matchArea } from "@/domain/providers/matching";
import { listAreas } from "@/server/catalog/service";
import { searchPlaces } from "./geocode";

/**
 * The task's service location. Set from the device (with consent), a map pin,
 * or an area (approximate fallback). Rounded to ~100 m on the server too.
 * Deleted automatically when the task closes (DB trigger).
 */

export type LocationInput =
  | { kind: "point"; point: LatLng; source: "device" | "map_pin" }
  | { kind: "area"; areaSlug: string }
  /** A place the user picked from an OpenStreetMap search: stored as an approximate area center. */
  | { kind: "place"; point: LatLng; label: string };

export type LocationResult = { ok: true } | { ok: false; message: string };

const OPEN_STATES = new Set(["CREATED", "UNDERSTANDING", "NEEDS_INFORMATION", "PLANNED"]);

export async function setServiceLocation(userId: string, taskId: string, input: LocationInput): Promise<LocationResult> {
  const supabase = await createSupabaseServerClient(); // ownership via RLS
  const { data: task } = await supabase.from("tasks").select("id, state, requirements").eq("id", taskId).maybeSingle();
  if (!task) return { ok: false, message: "We couldn't find that task." };
  if (!OPEN_STATES.has(task.state))
    return {
      ok: false,
      message: "The location can't be changed at this stage.",
    };

  let point: LatLng;
  let source: "device" | "map_pin" | "area";
  let label: string;
  if (input.kind === "area") {
    const { data: area } = await supabase
      .from("service_areas")
      .select("locality, city, center_lat, center_lng")
      .eq("slug", input.areaSlug)
      .maybeSingle();
    if (!area || area.center_lat === null || area.center_lng === null) return { ok: false, message: "Choose an area from the list." };
    point = { lat: Number(area.center_lat), lng: Number(area.center_lng) };
    source = "area";
    label = `${area.locality}, ${area.city} (approximate)`;
  } else if (input.kind === "place") {
    if (!isValidPoint(input.point)) return { ok: false, message: "That location isn't valid." };
    point = roundPoint(input.point);
    source = "area";
    label = `${input.label.slice(0, 120)} (approximate)`;
  } else {
    if (!isValidPoint(input.point)) return { ok: false, message: "That location isn't valid." };
    point = roundPoint(input.point);
    source = input.source;
    label = input.source === "device" ? "My current location (approximate)" : "Location pinned on the map";
  }

  const { error } = await systemWriter()
    .from("tasks")
    .update({
      service_lat: point.lat,
      service_lng: point.lng,
      location_source: source,
    })
    .eq("id", taskId)
    .eq("user_id", userId);
  if (error) {
    console.error("[location] update failed", error.code);
    return {
      ok: false,
      message: "Couldn't save the location. Please try again.",
    };
  }
  await systemWriter().from("task_events").insert({
    task_id: taskId,
    user_id: userId,
    type: "location_set",
    actor: "user",
    data: { source },
  });

  // If no written location yet, record a plain description so the request is complete.
  const hasText = Boolean((task.requirements as { location?: string | null } | null)?.location);
  if (!hasText) {
    await saveRequirements({
      userId,
      taskId,
      next: (known) => ({ ...(known ?? EMPTY_REQUIREMENTS), location: label }),
      actor: "user",
      source: "form",
    });
  }
  // Re-run discovery for an open plan so results reflect the new location.
  await refreshDiscovery(userId, taskId).catch(() => undefined);
  return { ok: true };
}

export async function widenSearch(userId: string, taskId: string): Promise<LocationResult> {
  const supabase = await createSupabaseServerClient();
  const { data: task } = await supabase.from("tasks").select("id, state, service_lat").eq("id", taskId).maybeSingle();
  if (!task) return { ok: false, message: "We couldn't find that task." };
  if (task.service_lat === null) return { ok: false, message: "Set the service location first." };
  const { error } = await systemWriter().from("tasks").update({ search_radius_km: WIDER_RADIUS_KM }).eq("id", taskId).eq("user_id", userId);
  if (error) return { ok: false, message: "Couldn't widen the search." };
  const r = await refreshDiscovery(userId, taskId);
  return r.ok ? { ok: true } : { ok: false, message: r.message ?? "Couldn't search again." };
}

/**
 * A task with a written location ("Baner, Pune") but no point: look the place up
 * on OpenStreetMap so providers can be searched by distance anywhere. Stored as
 * an approximate area center. Returns null if there's nothing to look up, no
 * match, or the lookup service couldn't be reached (callers fall back honestly).
 */
export async function pointFromWrittenLocation(userId: string, taskId: string, location: string | null | undefined): Promise<LatLng | null> {
  if (!location || isGeneratedLabel(location) || !cleanPlaceQuery(location)) return null;
  let point: LatLng | null = null;
  let how: "listed_area" | "place_search" = "place_search";
  // 1. A listed area named by locality: its curated center (no outside lookup).
  const area = (await listAreas()).find((a) => a.active && a.center_lat !== null && a.center_lng !== null && matchArea(location, a) === "locality");
  if (area) {
    point = { lat: Number(area.center_lat), lng: Number(area.center_lng) };
    how = "listed_area";
  } else {
    // 2. OpenStreetMap, with the user's saved city added to a bare place name.
    const supabase = await createSupabaseServerClient();
    const { data: prefs } = await supabase.from("user_preferences").select("city").eq("user_id", userId).maybeSingle();
    for (const q of placeQueries(location, prefs?.city)) {
      const found = await searchPlaces(q, 1);
      if (found === null) break; // service unreachable: don't hammer it
      if (found[0]) {
        point = found[0];
        break;
      }
    }
  }
  if (!point) return null;
  point = roundPoint(point);
  const { data, error } = await systemWriter()
    .from("tasks")
    .update({ service_lat: point.lat, service_lng: point.lng, location_source: "area" })
    .eq("id", taskId)
    .eq("user_id", userId)
    .is("service_lat", null)
    .select("id");
  if (error || !data?.length) return error ? null : point;
  await systemWriter().from("task_events").insert({
    task_id: taskId,
    user_id: userId,
    type: "location_set",
    actor: "system",
    data: { source: how },
  });
  return point;
}
