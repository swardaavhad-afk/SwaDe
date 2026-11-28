import "server-only";
import { extractedRequirementsSchema } from "@/domain/ai/turn-schema";
import { INTENTS, type Intent } from "@/domain/intents/catalog";
import { buildPlan, isPlannable } from "@/domain/plans/templates";
import type { Json } from "@/lib/supabase/database.types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { runAutoSteps } from "@/server/execution/executor";
import { systemWriter } from "@/server/system/admin-client";
import { transitionTask } from "@/server/tasks/transitions";

/**
 * Planning service. Creates a plan from deterministic templates once a
 * task's requirements are complete. Idempotent: an active plan built from
 * the same requirements is reused; changed requirements create a new
 * version and supersede the old one (the DB allows one active plan per task).
 *
 * Ownership is checked with the user's RLS client before any system write.
 */

export type PlanOutcome = "created" | "updated" | "unchanged" | "not_ready" | "not_plannable" | "failed";

function stableJson(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  return `{${Object.keys(v as Record<string, unknown>)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableJson((v as Record<string, unknown>)[k])}`)
    .join(",")}}`;
}

export async function ensurePlan(userId: string, taskId: string): Promise<PlanOutcome> {
  const supabase = await createSupabaseServerClient();
  const { data: task } = await supabase
    .from("tasks")
    .select("id, state, intent, category, category_details, requirements, requirements_complete")
    .eq("id", taskId)
    .maybeSingle();
  if (!task) return "failed";

  const intent = INTENTS.includes(task.intent as Intent) ? (task.intent as Intent) : null;
  if (!isPlannable(intent)) return "not_plannable";
  const req = extractedRequirementsSchema.safeParse(task.requirements);
  if (!task.requirements_complete || !req.success) return "not_ready";
  // Plans are created from UNDERSTANDING (first plan) or refreshed while PLANNED.
  if (task.state !== "UNDERSTANDING" && task.state !== "PLANNED") return "not_ready";

  // The plan is built from the requirements AND the chosen service + its details:
  // a change to any of them produces a new plan version (new search and brief).
  const snapshot = { ...req.data, _category: task.category, _details: task.category_details ?? null };

  const { data: active } = await supabase
    .from("task_plans")
    .select("id, version, requirements")
    .eq("task_id", taskId)
    .eq("status", "active")
    .maybeSingle();
  if (active && stableJson(active.requirements) === stableJson(snapshot)) {
    if (task.state === "UNDERSTANDING") {
      await transitionTask({ taskId, userId, from: "UNDERSTANDING", to: "PLANNED", actor: "system", type: "plan_ready" });
    }
    await runAutoSteps(userId, active.id); // idempotent: finished steps are skipped
    return "unchanged";
  }

  const draft = buildPlan(intent);
  if (!draft) return "not_plannable";

  const created = await insertPlanVersion({ taskId, userId, draft, snapshot, activeId: active?.id ?? null });
  if (created === "conflict") return "unchanged";
  if (!created) return "failed";
  const { planId, version } = created;
  const admin = systemWriter();

  const first = !active;
  if (task.state === "UNDERSTANDING") {
    await transitionTask({
      taskId,
      userId,
      from: "UNDERSTANDING",
      to: "PLANNED",
      actor: "system",
      type: "plan_ready",
      data: { plan_version: version, template: draft.template },
    });
  } else {
    await admin.from("task_events").insert({
      task_id: taskId,
      user_id: userId,
      type: "plan_updated",
      actor: "system",
      data: { plan_version: version },
    });
  }

  // Run the steps SwaDe can do itself, through the execution engine (audited).
  const done = await runAutoSteps(userId, planId);
  await admin.from("task_messages").insert({
    task_id: taskId,
    user_id: userId,
    role: "system",
    content: first
      ? `Your plan is ready: ${draft.steps.length} steps, ${done} already done. Steps that need providers aren't available yet, and nothing will be sent or booked without your approval.`
      : `Your plan was updated to match your new details (version ${version}).`,
    metadata: { kind: "plan", plan_version: version },
  });

  return first ? "created" : "updated";
}

/**
 * Supersede the active plan (if any) and insert a new version with its steps.
 * "conflict": another request created the active plan concurrently.
 * Callers must have verified ownership with the user's RLS client first.
 */
export async function insertPlanVersion(params: {
  taskId: string;
  userId: string;
  draft: NonNullable<ReturnType<typeof buildPlan>>;
  snapshot: unknown;
  activeId: string | null;
}): Promise<{ planId: string; version: number } | "conflict" | null> {
  const { taskId, userId, draft, snapshot, activeId } = params;
  const admin = systemWriter();
  const { data: latest } = await admin
    .from("task_plans")
    .select("version")
    .eq("task_id", taskId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  const version = (latest?.version ?? 0) + 1;

  if (activeId) {
    const { error } = await admin.from("task_plans").update({ status: "superseded" }).eq("id", activeId).eq("user_id", userId);
    if (error) {
      console.error("[plans] supersede failed", error.code);
      return null;
    }
  }

  const { data: plan, error: planErr } = await admin
    .from("task_plans")
    .insert({ task_id: taskId, user_id: userId, version, template: draft.template, requirements: snapshot as unknown as Json })
    .select("id")
    .single();
  if (planErr || !plan) {
    // 23505 = another request created the active plan concurrently: treat as done.
    if (planErr?.code === "23505") return "conflict";
    console.error("[plans] insert plan failed", planErr?.code);
    return null;
  }

  const { error: stepsErr } = await admin.from("task_steps").insert(
    draft.steps.map((s) => ({
      plan_id: plan.id,
      task_id: taskId,
      user_id: userId,
      position: s.position,
      kind: s.kind,
      title: s.title,
      description: s.description,
      action_kind: s.actionKind,
      risk: s.risk,
      requires_approval: s.requiresApproval,
      execution_mode: s.executionMode,
      availability: s.availability,
      status: s.status,
      depends_on: s.dependsOn,
      result: (s.result ?? null) as Json | null,
    })),
  );
  if (stepsErr) {
    console.error("[plans] insert steps failed", stepsErr.code);
    // Don't leave a step-less active plan behind.
    await admin.from("task_plans").update({ status: "superseded" }).eq("id", plan.id);
    return null;
  }

  return { planId: plan.id, version };
}

/**
 * Search the directory again (e.g. after new providers were listed). Resets
 * the plan's search and comparison steps and re-runs them through the
 * execution engine (audited). Only while the task is PLANNED.
 */
export async function refreshDiscovery(userId: string, taskId: string): Promise<{ ok: boolean; message?: string }> {
  const supabase = await createSupabaseServerClient();
  const { data: task } = await supabase.from("tasks").select("id, state").eq("id", taskId).maybeSingle();
  if (!task) return { ok: false, message: "We couldn't find that task." };
  if (task.state !== "PLANNED") return { ok: false, message: "You can search again while the plan is open." };
  const { data: plan } = await supabase.from("task_plans").select("id").eq("task_id", taskId).eq("status", "active").maybeSingle();
  if (!plan) return { ok: false, message: "This task has no plan yet." };

  const admin = systemWriter();
  const { error } = await admin
    .from("task_steps")
    .update({ status: "pending", result: null })
    .eq("plan_id", plan.id)
    .eq("user_id", userId)
    .in("kind", ["find_providers", "compare_options"])
    .in("status", ["done", "failed"]);
  if (error) return { ok: false, message: "Couldn't search again. Please try later." };
  await admin.from("task_events").insert({ task_id: taskId, user_id: userId, type: "discovery_refreshed", actor: "user" });
  await runAutoSteps(userId, plan.id);
  return { ok: true };
}
