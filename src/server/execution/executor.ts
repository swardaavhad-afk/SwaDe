import "server-only";
import type { ActionKind, ApprovalRecord } from "@/domain/approvals/risk";
import { extractedRequirementsSchema } from "@/domain/ai/turn-schema";
import { checkExecution, type ExecutionRefusal } from "@/domain/execution/guards";
import { isAutoRunnable, toolFor } from "@/domain/execution/tools";
import type { StepKind } from "@/domain/plans/capabilities";
import type { Json } from "@/lib/supabase/database.types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { describeDetails, type CategoryDetails } from "@/domain/catalog/request-fields";
import { getCategory } from "@/server/catalog/service";
import { loadDirectory } from "@/server/providers/directory";
import { loadNearby } from "@/server/geo/nearby";
import { DEFAULT_MAX_RADIUS_KM } from "@/domain/geo/nearby";
import { systemWriter } from "@/server/system/admin-client";
import { pointFromWrittenLocation } from "@/server/geo/location";
import type { LatLng } from "@/domain/geo/nearby";
import { afterDispatch, dispatchQuoteRequests } from "@/server/quotes/dispatch";
import { afterBookingDispatch, bookingScopeFrom, dispatchBooking } from "@/server/bookings/dispatch";

/**
 * The execution engine: the only place a plan step runs.
 *
 * 1. Load the step, task and any approval with the user's RLS client (ownership).
 * 2. checkExecution(): state, dependencies, capability, tool, approval, rate limit.
 * 3. Claim the step atomically (pending → in_progress) so it can't run twice.
 * 4. Run the tool, then record the result, consume the approval, and write the audit row.
 *
 * Every attempt, including refusals, is written to tool_runs.
 */

export const MAX_TOOL_RUNS_PER_HOUR = 60;

function hasDispatchScope(details: unknown): boolean {
  if (!details || typeof details !== "object" || Array.isArray(details)) return false;
  const d = details as Record<string, unknown>;
  return Array.isArray(d.providers) && d.providers.length > 0 && typeof d.brief === "string" && d.brief.length > 0;
}

export type ExecuteResult =
  | { ok: true; stepId: string }
  | { ok: false; reason: ExecutionRefusal | "NOT_FOUND" | "TOOL_FAILED" };

async function audit(row: {
  userId: string;
  taskId: string;
  stepId: string | null;
  approvalId?: string | null;
  toolId: string;
  actionKind: string | null;
  outcome: "success" | "failed" | "refused";
  reason?: string | null;
  durationMs?: number | null;
}) {
  const { error } = await systemWriter().from("tool_runs").insert({
    user_id: row.userId,
    task_id: row.taskId,
    step_id: row.stepId,
    approval_id: row.approvalId ?? null,
    tool_id: row.toolId,
    action_kind: row.actionKind,
    outcome: row.outcome,
    reason: row.reason ?? null,
    duration_ms: row.durationMs ?? null,
  });
  if (error) console.error("[execution] audit insert failed", error.code);
}

export async function executeStep(userId: string, stepId: string): Promise<ExecuteResult> {
  const supabase = await createSupabaseServerClient();
  const { data: step } = await supabase
    .from("task_steps")
    .select("id, plan_id, task_id, position, kind, status, availability, requires_approval, action_kind, depends_on")
    .eq("id", stepId)
    .maybeSingle();
  if (!step) return { ok: false, reason: "NOT_FOUND" };

  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const [{ data: plan }, { data: task }, { data: siblings }, { data: approvals }, { count: recentRuns }] = await Promise.all([
    supabase.from("task_plans").select("status").eq("id", step.plan_id).maybeSingle(),
    supabase.from("tasks").select("id, state, category, requirements, category_details, service_lat, service_lng, search_radius_km").eq("id", step.task_id).maybeSingle(),
    supabase.from("task_steps").select("position, status, kind, result").eq("plan_id", step.plan_id),
    supabase
      .from("task_approvals")
      .select("id, user_id, task_id, action, amount_minor, status, expires_at, details")
      .eq("task_id", step.task_id)
      .eq("status", "approved")
      .order("created_at", { ascending: false }),
    supabase.from("tool_runs").select("id", { count: "exact", head: true }).eq("user_id", userId).gte("created_at", hourAgo),
  ]);
  if (!task) return { ok: false, reason: "NOT_FOUND" };

  const kind = step.kind as StepKind;
  const tool = toolFor(kind);
  const toolId = tool?.id ?? `none:${kind}`;
  const action = (step.action_kind as ActionKind | null) ?? null;
  const approvalRow = action ? approvals?.find((a) => a.action === action) : undefined;
  const approval: ApprovalRecord | null = approvalRow
    ? {
        id: approvalRow.id,
        userId: approvalRow.user_id,
        taskId: approvalRow.task_id,
        action: approvalRow.action as ActionKind,
        approvedAmountMinor: approvalRow.amount_minor,
        currency: "INR",
        status: approvalRow.status === "approved" ? "approved" : "pending",
        expiresAt: new Date(approvalRow.expires_at),
      }
    : null;

  const verdict = checkExecution({
    planActive: plan?.status === "active",
    taskState: task.state,
    step: {
      status: step.status,
      availability: step.availability,
      requiresApproval: step.requires_approval,
      actionKind: action,
      dependsOn: step.depends_on,
    },
    completedPositions: new Set((siblings ?? []).filter((s) => s.status === "done").map((s) => s.position)),
    toolImplemented: Boolean(tool?.implemented && tool.run),
    approval,
    proposed: { userId, taskId: task.id, amountMinor: null },
    recentRuns: recentRuns ?? 0,
    maxRunsPerHour: MAX_TOOL_RUNS_PER_HOUR,
    now: new Date(),
  });
  if (!verdict.ok) {
    await audit({ userId, taskId: task.id, stepId, toolId, actionKind: action, outcome: "refused", reason: verdict.reason });
    return { ok: false, reason: verdict.reason };
  }

  // An approval to contact providers must say exactly who and what. Without that
  // scope it's refused (and audited) before anything is claimed or sent.
  if (
    (tool?.effect === "dispatch_quote_requests" && !hasDispatchScope(approvalRow?.details)) ||
    (tool?.effect === "dispatch_booking" && !bookingScopeFrom(approvalRow?.details))
  ) {
    await audit({ userId, taskId: task.id, stepId, toolId, actionKind: action, outcome: "refused", reason: "APPROVAL_INVALID" });
    return { ok: false, reason: "APPROVAL_INVALID" };
  }

  const admin = systemWriter();
  let point: LatLng | null =
    task.service_lat !== null && task.service_lng !== null ? { lat: Number(task.service_lat), lng: Number(task.service_lng) } : null;
  // A written location only ("Baner, Pune"): look it up on OpenStreetMap so the
  // search works by distance anywhere. Falls back to area matching if not found.
  if (!point && tool?.needsDirectory && task.category) {
    const written = (task.requirements as { location?: string | null } | null)?.location;
    point = await pointFromWrittenLocation(userId, task.id, written);
  }
  const maxRadiusKm = task.search_radius_km !== null ? Number(task.search_radius_km) : DEFAULT_MAX_RADIUS_KM;
  // Read-only inputs load while the step is claimed (they're used only if the claim succeeds).
  const loading = Promise.all([
    tool!.needsDirectory && point && task.category ? loadNearby(task.category, point, maxRadiusKm) : Promise.resolve(undefined),
    tool!.needsDirectory && !point ? loadDirectory(task.category) : Promise.resolve(null),
    getCategory(task.category),
  ]).then(
    (v) => ({ ok: true as const, v }),
    (e: unknown) => ({ ok: false as const, e }),
  );
  // Atomic claim: only one caller can move this step out of "pending".
  const { data: claimed } = await admin
    .from("task_steps")
    .update({ status: "in_progress" })
    .eq("id", stepId)
    .eq("user_id", userId)
    .eq("status", "pending")
    .select("id");
  if (!claimed?.length) {
    await audit({ userId, taskId: task.id, stepId, toolId, actionKind: action, outcome: "refused", reason: "STEP_NOT_PENDING" });
    return { ok: false, reason: "STEP_NOT_PENDING" };
  }
  const req = extractedRequirementsSchema.safeParse(task.requirements);
  const started = Date.now();
  try {
    if (!req.success) throw new Error("requirements missing");
    // Results of finished steps in this plan (e.g. search results for comparison).
    const previous: Partial<Record<StepKind, Record<string, unknown>>> = {};
    for (const s of siblings ?? []) {
      if (s.status === "done" && s.result && typeof s.result === "object" && !Array.isArray(s.result)) {
        previous[s.kind as StepKind] = s.result as Record<string, unknown>;
      }
    }
    const loaded = await loading;
    if (!loaded.ok) throw loaded.e;
    const [nearby, dir, cat] = loaded.v;
    const result = tool!.run!({
      category: task.category,
      categoryLabel: cat?.label ?? null,
      categoryActive: cat?.active ?? false,
      detailLines: cat ? describeDetails(cat.fields, task.category_details as CategoryDetails | null) : [],
      requirements: req.data,
      directory: dir?.entries,
      areas: dir?.areas,
      point,
      nearby,
      maxRadiusKm,
      previous,
      approvalDetails:
        approvalRow?.details && typeof approvalRow.details === "object" && !Array.isArray(approvalRow.details)
          ? (approvalRow.details as Record<string, unknown>)
          : null,
    });
    // Side effects happen BEFORE the step is marked done: if they fail, the step fails.
    let dispatched: Awaited<ReturnType<typeof dispatchQuoteRequests>> | null = null;
    if (tool!.effect === "dispatch_quote_requests") {
      if (!approval) throw new Error("dispatch without approval");
      dispatched = await dispatchQuoteRequests({
        userId,
        taskId: task.id,
        approvalId: approval.id,
        categoryId: task.category,
        providers: result.providers as { id: string; name: string }[],
        brief: result.brief as string,
      });
      Object.assign(result, { sent: dispatched });
    }
    let booked: Awaited<ReturnType<typeof dispatchBooking>> | null = null;
    if (tool!.effect === "dispatch_booking") {
      if (!approval) throw new Error("booking without approval");
      booked = await dispatchBooking({ userId, taskId: task.id, approvalId: approval.id, details: approvalRow?.details });
      Object.assign(result, { bookingId: booked.bookingId, channel: booked.channel });
    }
    const { error } = await admin
      .from("task_steps")
      .update({ status: "done", result: result as Json })
      .eq("id", stepId)
      .eq("user_id", userId);
    if (error) throw new Error(`step update failed: ${error.code}`);
    // Independent writes after the step is done: consume the approval and audit the run together.
    await Promise.all([
      approval ? admin.from("task_approvals").update({ status: "consumed" }).eq("id", approval.id).eq("status", "approved") : Promise.resolve(),
      audit({
        userId,
        taskId: task.id,
        stepId,
        approvalId: approval?.id ?? null,
        toolId,
        actionKind: action,
        outcome: "success",
        durationMs: Date.now() - started,
      }),
    ]);
    if (dispatched) await afterDispatch({ userId, taskId: task.id, planId: step.plan_id, result: dispatched });
    if (booked) {
      await afterBookingDispatch({ userId, taskId: task.id, planId: step.plan_id, result: booked, scope: bookingScopeFrom(approvalRow?.details)! });
    }
    return { ok: true, stepId };
  } catch (e) {
    await admin.from("task_steps").update({ status: "failed" }).eq("id", stepId).eq("user_id", userId);
    await audit({
      userId,
      taskId: task.id,
      stepId,
      toolId,
      actionKind: action,
      outcome: "failed",
      reason: (e instanceof Error ? e.message : "error").slice(0, 120),
      durationMs: Date.now() - started,
    });
    return { ok: false, reason: "TOOL_FAILED" };
  }
}

/**
 * Run every step SwaDe can do itself (internal, implemented, no approval), in
 * order, stopping at the first one that can't run. Used right after planning.
 */
export async function runAutoSteps(userId: string, planId: string): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { data: steps } = await supabase
    .from("task_steps")
    .select("id, kind, status, requires_approval")
    .eq("plan_id", planId)
    .order("position");
  let ran = 0;
  for (const s of steps ?? []) {
    if (s.status !== "pending") continue;
    if (!isAutoRunnable(s.kind as StepKind, s.requires_approval)) continue;
    const r = await executeStep(userId, s.id);
    if (r.ok) ran += 1;
  }
  return ran;
}
