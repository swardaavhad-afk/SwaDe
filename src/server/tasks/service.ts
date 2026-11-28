import "server-only";
import { quickRead, type QuickRead } from "@/domain/intents/quick-classifier";
import { buildIntroMessage } from "@/domain/tasks/intro-message";
import { checkTransition } from "@/domain/tasks/state-machine";
import { TERMINAL_STATES } from "@/domain/tasks/states";
import { deriveTaskTitle } from "@/domain/tasks/title";
import { seedRequirementsFromQuickRead } from "@/domain/plans/requirements-input";
import { isPlannable } from "@/domain/plans/templates";
import type { Json } from "@/lib/supabase/database.types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { runAssistantTurn, type TurnStatus } from "@/server/ai/engine";
import { isAiAvailable } from "@/server/ai/registry";
import { systemWriter } from "@/server/system/admin-client";
import { saveRequirements } from "./requirements";
import { transitionTask } from "./transitions";

/**
 * Task service. Every function receives an already-authenticated userId
 * (from the DAL). User-authored writes use the user's RLS client; system
 * writes use the system writer only after ownership is confirmed.
 */

export const LIMITS = {
  tasksPerHour: 20,
  messagesPerHour: 60,
  messageMaxLength: 2000,
} as const;

export type ServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "RATE_LIMITED" | "NOT_FOUND" | "CONFLICT" | "INTERNAL"; message: string };

const internal = (where: string, err?: { code?: string; message?: string } | null): ServiceResult<never> => {
  console.error(`[tasks] ${where}`, err?.code ?? err?.message ?? err);
  return { ok: false, code: "INTERNAL", message: "Something went wrong saving this. Please try again." };
};

const hourAgo = () => new Date(Date.now() - 60 * 60 * 1000).toISOString();

async function tasksCreatedLastHour(userId: string): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count, error } = await supabase
    .from("tasks")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("created_at", hourAgo());
  if (error) throw new Error(`count tasks: ${error.code}`);
  return count ?? 0;
}

async function userMessagesLastHour(userId: string): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count, error } = await supabase
    .from("task_messages")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("role", "user")
    .gte("created_at", hourAgo());
  if (error) throw new Error(`count messages: ${error.code}`);
  return count ?? 0;
}

export async function createTask(userId: string, requestText: string): Promise<ServiceResult<{ taskId: string; read: QuickRead }>> {
  if ((await tasksCreatedLastHour(userId)) >= LIMITS.tasksPerHour) {
    return { ok: false, code: "RATE_LIMITED", message: "You've started a lot of tasks in the last hour. Please try again a little later." };
  }

  const read = quickRead(requestText);
  const supabase = await createSupabaseServerClient();

  // 1. User-authored: the task itself (RLS insert; DB forces state CREATED).
  const { data: task, error } = await supabase
    .from("tasks")
    .insert({ user_id: userId, title: deriveTaskTitle(requestText, read), request_text: requestText })
    .select("id")
    .single();
  if (error || !task) return internal("insert task", error);

  // 2. User-authored: their request as the first message.
  const { error: msgErr } = await supabase
    .from("task_messages")
    .insert({ task_id: task.id, user_id: userId, role: "user", content: requestText });
  if (msgErr) return internal("insert first message", msgErr);

  // 3. System-authored: classification, event and SwaDe's first reply.
  const admin = systemWriter();
  const readJson = read as unknown as Json;
  const { error: updErr } = await admin
    .from("tasks")
    .update({ intent: read.intent, category: read.category?.id ?? null, quick_read: readJson })
    .eq("id", task.id)
    .eq("user_id", userId);
  if (updErr) return internal("store quick read", updErr);

  await admin.from("task_events").insert({
    task_id: task.id,
    user_id: userId,
    type: "task_created",
    actor: "user",
    to_state: "CREATED",
    data: { source: "workspace" },
  });

  // Disallowed requests are closed by rules (no AI call). Otherwise, when AI
  // is available it writes the first reply; the rule-based reply is the
  // fallback whenever AI is off or fails.
  let aiStatus: TurnStatus = "unavailable";
  if (read.intent !== "unsupported" && isAiAvailable()) {
    aiStatus = await runAssistantTurn(userId, task.id).catch((e: unknown) => {
      console.error("[tasks] assistant turn crashed", e instanceof Error ? e.message : e);
      return "failed" as const;
    });
  }
  if (aiStatus !== "replied") {
    const { error: replyErr } = await admin.from("task_messages").insert({
      task_id: task.id,
      user_id: userId,
      role: "assistant",
      content: buildIntroMessage(read),
      metadata: { kind: "quick_read", engine: "rules", read: readJson },
    });
    if (replyErr) return internal("insert intro message", replyErr);

    // Without an AI reply, start from what the rules picked up (only what the user wrote).
    // This moves the task to "needs details" or straight to a plan if nothing is missing.
    if (isPlannable(read.intent)) {
      const seeded = await saveRequirements({
        userId,
        taskId: task.id,
        next: () => seedRequirementsFromQuickRead(read),
        actor: "system",
        source: "quick_read",
      });
      if (!seeded.ok) console.error("[tasks] seeding requirements failed", seeded.code);
    }
  }

  if (read.intent === "unsupported") {
    const moved = await transitionTask({ taskId: task.id, userId, from: "CREATED", to: "UNDERSTANDING", actor: "system", type: "classification_started" });
    if (moved) {
      await transitionTask({
        taskId: task.id,
        userId,
        from: "UNDERSTANDING",
        to: "UNSUPPORTED",
        actor: "system",
        type: "request_unsupported",
        data: { engine: "rules" },
      });
    }
  }

  return { ok: true, data: { taskId: task.id, read } };
}

export async function addUserMessage(userId: string, taskId: string, content: string): Promise<ServiceResult<null>> {
  const supabase = await createSupabaseServerClient();
  const { data: task } = await supabase.from("tasks").select("id, state").eq("id", taskId).maybeSingle();
  if (!task) return { ok: false, code: "NOT_FOUND", message: "We couldn't find that task." };
  if (TERMINAL_STATES.has(task.state)) {
    return { ok: false, code: "CONFLICT", message: "This task is closed. Start a new task to continue." };
  }
  if ((await userMessagesLastHour(userId)) >= LIMITS.messagesPerHour) {
    return { ok: false, code: "RATE_LIMITED", message: "You're sending messages very quickly. Please wait a little and try again." };
  }
  const { error } = await supabase.from("task_messages").insert({ task_id: taskId, user_id: userId, role: "user", content });
  if (error) return internal("insert user message", error);

  if (isAiAvailable()) {
    await runAssistantTurn(userId, taskId).catch((e: unknown) => {
      console.error("[tasks] assistant turn crashed", e instanceof Error ? e.message : e);
    });
  }
  return { ok: true, data: null };
}

export async function cancelTask(userId: string, taskId: string): Promise<ServiceResult<null>> {
  const supabase = await createSupabaseServerClient();
  // Ownership check with the user's own client (RLS).
  const { data: task } = await supabase.from("tasks").select("id, state").eq("id", taskId).maybeSingle();
  if (!task) return { ok: false, code: "NOT_FOUND", message: "We couldn't find that task." };

  const check = checkTransition(task.state, "CANCELLED", { actor: "user" });
  if (!check.ok) {
    return {
      ok: false,
      code: "CONFLICT",
      message: TERMINAL_STATES.has(task.state) ? "This task is already closed." : "This task can't be cancelled at its current stage.",
    };
  }
  const moved = await transitionTask({ taskId, userId, from: task.state, to: "CANCELLED", actor: "user", type: "task_cancelled" });
  if (!moved) return { ok: false, code: "CONFLICT", message: "This task changed in the meantime. Refresh and try again." };

  await systemWriter().from("task_messages").insert({
    task_id: taskId,
    user_id: userId,
    role: "system",
    content: "You cancelled this task. Nothing further will happen on it.",
  });
  return { ok: true, data: null };
}
