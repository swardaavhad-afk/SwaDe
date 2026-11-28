import "server-only";
import { checkTransition, type TransitionContext } from "@/domain/tasks/state-machine";
import type { TaskActor, TaskState } from "@/domain/tasks/states";
import type { Json } from "@/lib/supabase/database.types";
import { systemWriter } from "@/server/system/admin-client";

/**
 * The one way the server changes a task's state: validated by the TS state
 * machine, enforced again by the DB trigger, compare-and-set on the current
 * state (no lost updates), and logged as a task event.
 *
 * Callers must have verified ownership with the user's RLS client first.
 */
export async function transitionTask(params: {
  taskId: string;
  userId: string;
  from: TaskState;
  to: TaskState;
  actor: TaskActor;
  type: string;
  data?: Json;
  /** Evidence for guarded transitions (approval on record, completion evidence). */
  context?: Omit<TransitionContext, "actor">;
}): Promise<boolean> {
  const { taskId, userId, from, to, actor, type, data } = params;
  const check = checkTransition(from, to, { actor, ...params.context });
  if (!check.ok) {
    console.error(`[tasks] blocked transition ${from}→${to}: ${check.reason}`);
    return false;
  }
  const admin = systemWriter();
  const { data: updated, error } = await admin
    .from("tasks")
    .update({ state: to })
    .eq("id", taskId)
    .eq("user_id", userId)
    .eq("state", from)
    .select("id");
  if (error || !updated?.length) {
    console.error("[tasks] transition update failed", error?.code ?? "no row (state changed?)");
    return false;
  }
  const { error: evErr } = await admin
    .from("task_events")
    .insert({ task_id: taskId, user_id: userId, type, actor, from_state: from, to_state: to, data: data ?? null });
  if (evErr) console.error("[tasks] event insert failed", evErr.code);
  return true;
}

/** Apply a sequence of transitions; stops at the first failure. Returns the final state reached. */
export async function transitionPath(params: {
  taskId: string;
  userId: string;
  from: TaskState;
  path: TaskState[];
  actor: TaskActor;
  type: string;
  data?: Json;
  /** Evidence for guarded transitions, applied to every step of the path. */
  context?: Omit<TransitionContext, "actor">;
}): Promise<TaskState> {
  let current = params.from;
  for (const to of params.path) {
    const ok = await transitionTask({ ...params, from: current, to });
    if (!ok) break;
    current = to;
  }
  return current;
}
