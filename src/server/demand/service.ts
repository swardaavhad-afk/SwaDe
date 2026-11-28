import "server-only";
import { extractedRequirementsSchema } from "@/domain/ai/turn-schema";
import { coverageFor, matchArea } from "@/domain/providers/matching";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCategory, listAreas } from "@/server/catalog/service";
import { systemWriter } from "@/server/system/admin-client";

/**
 * Unmet demand → provider acquisition. When no providers are listed for a
 * task's service and area, the customer can ask SwaDe to find some. That's a
 * genuine request: staff see it (ranked by service × area) and recruit
 * providers with consent. Nothing is shared with anyone and no provider is
 * invented; the task stays honest until a real provider is listed.
 */

export type DemandResult = { ok: true; already: boolean } | { ok: false; message: string };

export async function requestProviders(userId: string, taskId: string): Promise<DemandResult> {
  const supabase = await createSupabaseServerClient(); // ownership via RLS
  const { data: task } = await supabase.from("tasks").select("id, state, category, requirements").eq("id", taskId).maybeSingle();
  if (!task) return { ok: false, message: "We couldn't find that task." };
  if (!task.category) return { ok: false, message: "Choose a service for this task first." };

  const { data: existing } = await supabase.from("service_demand").select("id").eq("task_id", taskId).maybeSingle();
  if (existing) return { ok: true, already: true };

  const req = extractedRequirementsSchema.safeParse(task.requirements);
  const location = (req.success ? req.data.location : null) ?? "Not given";
  const areas = await listAreas();
  const area = areas.find((a) => matchArea(location, { slug: a.slug, locality: a.locality, city: a.city }) === "locality");

  const admin = systemWriter();
  const { error } = await admin.from("service_demand").insert({
    user_id: userId,
    task_id: taskId,
    category_id: task.category,
    area_text: location.slice(0, 200),
    area_id: area?.id ?? null,
  });
  if (error) {
    if (error.code === "23505") return { ok: true, already: true };
    console.error("[demand] insert failed", error.code);
    return { ok: false, message: "Couldn't save your request. Please try again." };
  }

  const cat = await getCategory(task.category);
  const covered = coverageFor(location, areas.map((a) => ({ slug: a.slug, locality: a.locality, city: a.city })));
  await admin.from("task_events").insert({ task_id: taskId, user_id: userId, type: "providers_requested", actor: "user" });
  await admin.from("task_messages").insert({
    task_id: taskId,
    user_id: userId,
    role: "system",
    content: `Noted: you'd like ${cat?.label ?? "this service"} providers in ${location}. The SwaDe team uses these requests to invite local providers who agree to be listed${covered ? "" : ", and to decide which areas to open next"}. Use "Search again" later to check. Nothing has been shared with anyone.`,
    metadata: { kind: "demand" },
  });
  return { ok: true, already: false };
}

export interface DemandSummaryRow {
  categoryId: string | null;
  categoryLabel: string;
  area: string;
  open: number;
  recruiting: number;
  fulfilled: number;
  latest: string;
  ids: string[];
}

/** Staff view: demand grouped by service × area, most requested first. */
export async function demandSummary(): Promise<DemandSummaryRow[]> {
  const admin = systemWriter();
  const { data, error } = await admin
    .from("service_demand")
    .select("id, category_id, area_text, area_id, status, created_at")
    .neq("status", "closed")
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) return [];
  const [{ data: cats }, { data: areas }] = await Promise.all([
    admin.from("service_categories").select("id, label"),
    admin.from("service_areas").select("id, locality, city"),
  ]);
  const catLabel = new Map((cats ?? []).map((c) => [c.id, c.label]));
  const areaLabel = new Map((areas ?? []).map((a) => [a.id, `${a.locality}, ${a.city}`]));
  const groups = new Map<string, DemandSummaryRow>();
  for (const d of data ?? []) {
    const area = d.area_id ? areaLabel.get(d.area_id)! : d.area_text.trim().toLowerCase().replace(/\s+/g, " ");
    const key = `${d.category_id}|${area}`;
    const g = groups.get(key) ?? {
      categoryId: d.category_id,
      categoryLabel: d.category_id ? (catLabel.get(d.category_id) ?? d.category_id) : "Unknown service",
      area,
      open: 0,
      recruiting: 0,
      fulfilled: 0,
      latest: d.created_at,
      ids: [],
    };
    if (d.status === "open") g.open += 1;
    else if (d.status === "recruiting") g.recruiting += 1;
    else if (d.status === "fulfilled") g.fulfilled += 1;
    g.ids.push(d.id);
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => b.open + b.recruiting - (a.open + a.recruiting));
}

export async function setDemandStatus(ids: string[], status: "recruiting" | "fulfilled" | "closed"): Promise<boolean> {
  if (ids.length === 0 || ids.length > 1000) return false;
  const { error } = await systemWriter().from("service_demand").update({ status }).in("id", ids);
  return !error;
}
