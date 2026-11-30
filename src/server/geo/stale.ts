import "server-only";
import { systemWriter } from "@/server/system/admin-client";

/**
 * When the written location changes, a point that came from the old text (a
 * place lookup or an area center) no longer matches: clear it so the next search
 * uses the new place. Device locations and map pins are kept (set deliberately).
 */
export async function clearStaleAreaPoint(userId: string, taskId: string, before: string | null | undefined, after: string | null | undefined) {
  const prev = (before ?? "").trim();
  if (!prev || prev === (after ?? "").trim()) return;
  const { error } = await systemWriter()
    .from("tasks")
    .update({ service_lat: null, service_lng: null, location_source: null })
    .eq("id", taskId)
    .eq("user_id", userId)
    .eq("location_source", "area");
  if (error) console.error("[location] clear failed", error.code);
}
