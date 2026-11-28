import "server-only";
import { extractedRequirementsSchema } from "@/domain/ai/turn-schema";
import { describeDetails, type CategoryDetails } from "@/domain/catalog/request-fields";
import { buildQuotationBrief } from "@/domain/plans/brief";
import { MAX_PROVIDERS_PER_TASK } from "@/domain/quotes/quotes";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requestApproval } from "@/server/approvals/service";
import { getCategory } from "@/server/catalog/service";

/**
 * The customer picks providers from the search results. SwaDe then asks for
 * approval to send them the brief: the approval's scope (immutable) records
 * exactly which providers and the exact text they'll receive.
 */

export type ShortlistResult = { ok: true } | { ok: false; message: string };

/** Provider ids and names found by the plan's search step (both result shapes). */
export function candidatesFrom(result: unknown): { id: string; name: string }[] {
  const r = result && typeof result === "object" && !Array.isArray(result) ? (result as Record<string, unknown>) : null;
  const matches = Array.isArray(r?.matches) ? (r!.matches as unknown[]) : [];
  const out: { id: string; name: string }[] = [];
  for (const m of matches) {
    const o = m && typeof m === "object" ? (m as Record<string, unknown>) : null;
    if (!o) continue;
    if (typeof o.id === "string" && typeof o.businessName === "string") out.push({ id: o.id, name: o.businessName });
    const p = o.provider && typeof o.provider === "object" ? (o.provider as Record<string, unknown>) : null;
    if (p && typeof p.id === "string" && typeof p.businessName === "string") out.push({ id: p.id, name: p.businessName });
  }
  return out;
}

export async function requestQuotesApproval(
  userId: string,
  taskId: string,
  input: { providerIds: string[]; includeBudget: boolean },
): Promise<ShortlistResult> {
  const supabase = await createSupabaseServerClient(); // ownership via RLS
  const { data: task } = await supabase
    .from("tasks")
    .select("id, state, category, requirements, category_details")
    .eq("id", taskId)
    .maybeSingle();
  if (!task) return { ok: false, message: "We couldn't find that task." };
  if (task.state !== "PLANNED") return { ok: false, message: "You can pick providers while the plan is open." };
  const { data: plan } = await supabase.from("task_plans").select("id").eq("task_id", taskId).eq("status", "active").maybeSingle();
  if (!plan) return { ok: false, message: "This task has no plan yet." };
  const { data: steps } = await supabase
    .from("task_steps")
    .select("id, kind, status, action_kind, availability, result, position")
    .eq("plan_id", plan.id)
    .order("position");
  const find = steps?.find((s) => s.kind === "find_providers" && s.status === "done");
  const gate = steps?.find((s) => s.kind === "approve" && s.action_kind === "send_quotation_request" && s.status === "pending");
  const send = steps?.find((s) => s.kind === "send_requests");
  if (!find || !gate || !send || send.availability !== "available") {
    return { ok: false, message: "This plan can't send requests to providers." };
  }

  // Only providers this search actually found can be picked.
  const found = new Map(candidatesFrom(find.result).map((c) => [c.id, c.name]));
  const picked = input.providerIds.filter((id) => found.has(id));
  if (picked.length !== input.providerIds.length || picked.length === 0) {
    return { ok: false, message: "Pick providers from the search results." };
  }
  // Earlier rounds: nobody is asked twice, and the per-task total is capped (also enforced by the DB).
  const { data: earlier, error: earlierErr } = await supabase.from("quote_requests").select("provider_id").eq("task_id", taskId);
  if (earlierErr) return { ok: false, message: "Couldn't check earlier requests. Please try again." };
  const asked = new Set((earlier ?? []).map((r) => r.provider_id));
  if (picked.some((id) => asked.has(id))) return { ok: false, message: "You've already asked some of these providers." };
  if ((earlier?.length ?? 0) + picked.length > MAX_PROVIDERS_PER_TASK) {
    const left = MAX_PROVIDERS_PER_TASK - (earlier?.length ?? 0);
    return { ok: false, message: `You can ask ${left} more provider${left === 1 ? "" : "s"} for this task.` };
  }

  const req = extractedRequirementsSchema.safeParse(task.requirements);
  if (!req.success) return { ok: false, message: "Some details are missing. Edit the details first." };
  const cat = await getCategory(task.category);
  const brief = buildQuotationBrief(
    cat?.label ?? null,
    req.data,
    cat ? describeDetails(cat.fields, task.category_details as CategoryDetails | null) : [],
    {
      includeBudget: input.includeBudget,
    },
  );
  const providers = picked.map((id) => ({ id, name: found.get(id)! }));
  const names = providers.map((p) => p.name);
  const list = names.length <= 2 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  const r = await requestApproval({
    userId,
    taskId,
    stepId: gate.id,
    summary: `Send your request to ${providers.length} provider${providers.length === 1 ? "" : "s"}: ${list}. They'll be asked for a quote.`,
    amountMinor: null,
    details: { providers, brief, include_budget: input.includeBudget, not_shared: ["name", "phone", "email", "map_location"] },
  });
  return r.ok ? { ok: true } : { ok: false, message: r.message };
}
