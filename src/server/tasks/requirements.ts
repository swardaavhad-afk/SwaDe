import "server-only";
import { missingFields, planTransitions } from "@/domain/ai/turn-outcome";
import { extractedRequirementsSchema, type ExtractedRequirements } from "@/domain/ai/turn-schema";
import { INTENTS, type Intent } from "@/domain/intents/catalog";
import { applyRequirementsInput, type RequirementsInput } from "@/domain/plans/requirements-input";
import { TERMINAL_STATES } from "@/domain/tasks/states";
import type { Json } from "@/lib/supabase/database.types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ensurePlan, type PlanOutcome } from "@/server/plans/service";
import { systemWriter } from "@/server/system/admin-client";
import { clearStaleAreaPoint } from "@/server/geo/stale";
import { transitionPath } from "./transitions";

/**
 * Store task requirements (from the details form, the quick read, or the AI
 * engine), recompute what's missing, move the task through the
 * information-gathering states and plan it when complete.
 */

export type RequirementsResult =
  | { ok: true; missing: string[]; plan: PlanOutcome }
  | { ok: false; code: "NOT_FOUND" | "CONFLICT" | "INTERNAL"; message: string };

export async function saveRequirements(params: {
  userId: string;
  taskId: string;
  next: (known: ExtractedRequirements | null) => ExtractedRequirements;
  actor: "user" | "system";
  source: "form" | "quick_read";
  /** Service chosen/corrected by the user, with its validated category-specific details. */
  category?: { id: string; details: Record<string, string | number> };
}): Promise<RequirementsResult> {
  const { userId, taskId, actor, source } = params;
  const supabase = await createSupabaseServerClient();
  const { data: task } = await supabase
    .from("tasks")
    .select("id, state, intent, requirements")
    .eq("id", taskId)
    .maybeSingle();
  if (!task) return { ok: false, code: "NOT_FOUND", message: "We couldn't find that task." };
  if (TERMINAL_STATES.has(task.state)) return { ok: false, code: "CONFLICT", message: "This task is closed." };

  const intent = INTENTS.includes(task.intent as Intent) ? (task.intent as Intent) : null;
  if (!intent || intent === "unsupported") {
    return { ok: false, code: "CONFLICT", message: "SwaDe can't plan this kind of request yet." };
  }

  // Once an approval is pending or work has started, the details are what was
  // approved: changing them would silently change the scope of the approval.
  const EDITABLE = new Set(["CREATED", "UNDERSTANDING", "NEEDS_INFORMATION", "PLANNED"]);
  if (!EDITABLE.has(task.state)) {
    return {
      ok: false,
      code: "CONFLICT",
      message: "Details can't be changed while an approval is pending or the task is under way.",
    };
  }

  const known = extractedRequirementsSchema.safeParse(task.requirements);
  const requirements = params.next(known.success ? known.data : null);
  const missing = missingFields(intent, requirements);
  const complete = missing.length === 0;

  // A planned task can't go back to gathering information (state machine), and
  // its plan must stay consistent with its details: allow edits, not removals.
  if (task.state !== "CREATED" && task.state !== "UNDERSTANDING" && task.state !== "NEEDS_INFORMATION" && !complete) {
    return {
      ok: false,
      code: "CONFLICT",
      message: "This task already has a plan, so its required details can be changed but not removed.",
    };
  }

  const admin = systemWriter();
  const { error } = await admin
    .from("tasks")
    .update({
      requirements: requirements as unknown as Json,
      requirements_complete: complete,
      ...(params.category ? { category: params.category.id, category_details: params.category.details as Json } : {}),
    })
    .eq("id", taskId)
    .eq("user_id", userId);
  if (error) {
    console.error("[requirements] update failed", error.code);
    return { ok: false, code: "INTERNAL", message: "We couldn't save these details. Please try again." };
  }
  await clearStaleAreaPoint(userId, taskId, known.success ? known.data.location : null, requirements.location);

  if (source === "form") {
    await admin.from("task_events").insert({
      task_id: taskId,
      user_id: userId,
      type: "requirements_updated",
      actor,
      data: { missing },
    });
  }

  // Information-gathering states only (PLANNED and later stay where they are).
  const state = await transitionPath({
    taskId,
    userId,
    from: task.state,
    path: planTransitions(task.state, missing),
    actor,
    type: "requirements_reviewed",
    data: { missing, source },
  });

  const plan = complete && (state === "UNDERSTANDING" || state === "PLANNED") ? await ensurePlan(userId, taskId) : "not_ready";
  return { ok: true, missing, plan };
}

export function fromForm(input: RequirementsInput, submitted: ReadonlySet<keyof ExtractedRequirements>) {
  return (known: ExtractedRequirements | null) => applyRequirementsInput(known, input, submitted);
}
