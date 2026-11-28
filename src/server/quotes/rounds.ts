import "server-only";
import { INTENTS, type Intent } from "@/domain/intents/catalog";
import { buildPlan, isPlannable } from "@/domain/plans/templates";
import { MAX_SHORTLIST, askMoreStatus } from "@/domain/quotes/quotes";
import type { TaskState } from "@/domain/tasks/states";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { runAutoSteps } from "@/server/execution/executor";
import { insertPlanVersion } from "@/server/plans/service";
import { systemWriter } from "@/server/system/admin-client";
import { transitionTask } from "@/server/tasks/transitions";
import { closeExpiredRequest } from "@/server/bookings/choose";

/**
 * Ask more providers (backlog 8.8). Once the current round of quote requests
 * has finished, the customer can start another round. That round reuses the
 * normal path end to end, with no parallel subsystem:
 *   new plan version (same requirements) → PLANNED → fresh search (executor,
 *   audited) → shortlist (providers already asked are excluded) → approval
 *   naming the new providers → dispatch.
 * Earlier requests and quotes stay on the task and remain visible.
 */

export type RoundResult = { ok: true } | { ok: false; message: string };

const FROM_STATES: ReadonlySet<TaskState> = new Set(["WAITING_FOR_PROVIDER", "OPTIONS_READY"]);

/** The active plan has already sent its requests (so a new round needs a new plan version). */
export function planAlreadySent(steps: { kind: string; status: string }[]): boolean {
  return steps.some((s) => s.kind === "send_requests" && s.status === "done");
}

export async function startAnotherRound(userId: string, taskId: string): Promise<RoundResult> {
  const supabase = await createSupabaseServerClient(); // ownership via RLS
  const { data: task } = await supabase.from("tasks").select("id, state, intent").eq("id", taskId).maybeSingle();
  if (!task) return { ok: false, message: "We couldn't find that task." };

  const { data: active } = await supabase
    .from("task_plans")
    .select("id, requirements")
    .eq("task_id", taskId)
    .eq("status", "active")
    .maybeSingle();
  if (!active) return { ok: false, message: "This task has no plan." };
  const { data: activeSteps } = await supabase.from("task_steps").select("kind, status").eq("plan_id", active.id);
  const sent = planAlreadySent(activeSteps ?? []);
  // PLANNED with a plan that already sent: an earlier attempt moved the task but
  // couldn't create the new plan. Let the customer retry from there.
  const resuming = task.state === "PLANNED" && sent;
  if (!FROM_STATES.has(task.state) && !resuming) {
    return { ok: false, message: "You can ask more providers once your requests have gone out." };
  }
  if (!sent) return { ok: false, message: "You can ask more providers once your requests have gone out." };

  await closeExpiredRequest(userId, taskId); // an unanswered booking request that expired doesn't block a new round
  const { data: booking } = await supabase.from("bookings").select("id").eq("task_id", taskId).in("status", ["requested", "confirmed", "in_progress"]).maybeSingle();
  if (booking) return { ok: false, message: "This task has a booking in progress." };

  const { data: requests, error: reqErr } = await supabase.from("quote_requests").select("status, expires_at").eq("task_id", taskId);
  if (reqErr) return { ok: false, message: "Couldn't check your requests. Please try again." };
  const status = askMoreStatus((requests ?? []).map((r) => ({ status: r.status, expiresAt: r.expires_at })));
  if (!status.ok) return { ok: false, message: status.message };

  const intent = INTENTS.includes(task.intent as Intent) ? (task.intent as Intent) : null;
  const draft = isPlannable(intent) ? buildPlan(intent) : null;
  if (!draft || !draft.steps.some((s) => s.kind === "send_requests" && s.availability === "available")) {
    return { ok: false, message: "This kind of task can't send requests to providers." };
  }

  // State first, compare-and-set: a double click or a concurrent change can't
  // start two rounds, and if the move is refused nothing has changed.
  if (!resuming) {
    const moved = await transitionTask({
      taskId,
      userId,
      from: task.state,
      to: "PLANNED",
      actor: "user",
      type: "quote_round_started",
      data: { asked_so_far: requests?.length ?? 0 },
    });
    if (!moved) return { ok: false, message: "This task changed in the meantime. Refresh the page." };
  }

  // Same requirements snapshot: editing details later still compares equal.
  const created = await insertPlanVersion({ taskId, userId, draft, snapshot: active.requirements, activeId: active.id });
  if (created === "conflict") return { ok: false, message: "A new search is already being prepared. Refresh the page." };
  if (!created) return { ok: false, message: "Couldn't start a new search. Please try again." };

  await runAutoSteps(userId, created.planId); // fresh search + comparison through the execution engine
  await systemWriter()
    .from("task_messages")
    .insert({
      task_id: taskId,
      user_id: userId,
      role: "system",
      content: `SwaDe searched again so you can ask more providers (up to ${Math.min(status.remaining, MAX_SHORTLIST)} this time). Providers you've already asked aren't offered again, and their replies stay below. Nothing is sent without your approval.`,
      metadata: { kind: "quote_round_started", plan_version: created.version },
    });
  return { ok: true };
}
