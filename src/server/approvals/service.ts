import "server-only";
import { riskOf, type ActionKind } from "@/domain/approvals/risk";
import { approvalLifetimeMs, isDecidable } from "@/domain/execution/guards";
import { TOOLS } from "@/domain/execution/tools";
import type { Json } from "@/lib/supabase/database.types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { executeStep } from "@/server/execution/executor";
import { systemWriter } from "@/server/system/admin-client";
import { transitionTask } from "@/server/tasks/transitions";

/**
 * Approvals (spec § 21). An approval request states exactly what SwaDe wants
 * to do, the cost (if any) and when the request expires. The user approves or
 * declines it; approval is never inferred from other messages.
 *
 * Requests are only created when the gated action can actually run (its tool
 * is implemented). Asking for approval of something SwaDe can't do would be
 * misleading.
 */

export type ApprovalResult = { ok: true } | { ok: false; code: "NOT_FOUND" | "EXPIRED" | "CONFLICT" | "INTERNAL"; message: string };

export async function requestApproval(params: {
  userId: string;
  taskId: string;
  stepId: string;
  summary: string;
  amountMinor: number | null;
  details?: Json;
}): Promise<ApprovalResult> {
  const supabase = await createSupabaseServerClient();
  const { data: step } = await supabase
    .from("task_steps")
    .select("id, kind, action_kind, requires_approval, status, task_id")
    .eq("id", params.stepId)
    .eq("task_id", params.taskId)
    .maybeSingle();
  const { data: task } = await supabase.from("tasks").select("id, state").eq("id", params.taskId).maybeSingle();
  if (!step || !task) return { ok: false, code: "NOT_FOUND", message: "Step not found." };
  if (step.kind !== "approve" || !step.requires_approval || step.status !== "pending" || !step.action_kind) {
    return { ok: false, code: "CONFLICT", message: "This step doesn't take an approval." };
  }
  const action = step.action_kind as ActionKind;
  if (!TOOLS.some((t) => t.action === action && t.implemented)) {
    return { ok: false, code: "CONFLICT", message: "SwaDe can't carry out this action yet, so it won't ask for approval." };
  }
  // Plan steps are approved from the plan; choosing a booking happens among the options.
  const from = startStateFor(action);
  if (task.state !== from) return { ok: false, code: "CONFLICT", message: "The task isn't ready for an approval." };

  const risk = riskOf(action);
  const admin = systemWriter();
  const { data: approval, error } = await admin
    .from("task_approvals")
    .insert({
      task_id: params.taskId,
      step_id: params.stepId,
      user_id: params.userId,
      action,
      risk,
      summary: params.summary,
      details: params.details ?? null,
      amount_minor: params.amountMinor,
      expires_at: new Date(Date.now() + approvalLifetimeMs(risk)).toISOString(),
    })
    .select("id")
    .single();
  if (error || !approval) return { ok: false, code: "INTERNAL", message: "Couldn't create the approval request." };

  await transitionTask({
    taskId: params.taskId,
    userId: params.userId,
    from,
    to: "AWAITING_APPROVAL",
    actor: "system",
    type: "approval_requested",
    data: { approval_id: approval.id, action },
  });
  return { ok: true };
}

/** Where a task waits before (and returns to after) an approval of this action. */
export function startStateFor(action: string): "PLANNED" | "OPTIONS_READY" {
  return action === "confirm_paid_booking" ? "OPTIONS_READY" : "PLANNED";
}

async function loadApproval(approvalId: string) {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("task_approvals")
    .select("id, task_id, step_id, user_id, action, summary, status, expires_at")
    .eq("id", approvalId)
    .maybeSingle();
  if (!data) return null;
  const { data: task } = await supabase.from("tasks").select("id, state").eq("id", data.task_id).maybeSingle();
  return task ? { approval: data, task } : null;
}

/** Return the task to its plan (or its options, for a booking) when no decision is pending any more. */
async function backToPlan(userId: string, taskId: string, state: string, type: string, actor: "user" | "system", action: string) {
  if (state !== "AWAITING_APPROVAL") return;
  const supabase = await createSupabaseServerClient();
  const { count } = await supabase
    .from("task_approvals")
    .select("id", { count: "exact", head: true })
    .eq("task_id", taskId)
    .eq("status", "pending");
  if ((count ?? 0) === 0) {
    await transitionTask({ taskId, userId, from: "AWAITING_APPROVAL", to: startStateFor(action), actor, type });
  }
}

export async function decideApproval(userId: string, approvalId: string, decision: "approve" | "decline"): Promise<ApprovalResult> {
  const loaded = await loadApproval(approvalId); // RLS: only the owner's approvals load
  if (!loaded) return { ok: false, code: "NOT_FOUND", message: "We couldn't find that approval request." };
  const { approval, task } = loaded;
  const admin = systemWriter();

  if (approval.status !== "pending") {
    return { ok: false, code: "CONFLICT", message: "This request has already been decided." };
  }
  if (!isDecidable({ status: "pending", expiresAt: new Date(approval.expires_at) })) {
    await admin.from("task_approvals").update({ status: "expired" }).eq("id", approvalId).eq("status", "pending");
    await admin.from("task_events").insert({ task_id: task.id, user_id: userId, type: "approval_expired", actor: "system", data: { approval_id: approvalId } });
    await backToPlan(userId, task.id, task.state, "approval_expired", "system", approval.action);
    return { ok: false, code: "EXPIRED", message: "This request has expired. Nothing was done. SwaDe will ask again if needed." };
  }

  if (decision === "decline") {
    const { data: updated } = await admin
      .from("task_approvals")
      .update({ status: "declined" })
      .eq("id", approvalId)
      .eq("status", "pending")
      .select("id");
    if (!updated?.length) return { ok: false, code: "CONFLICT", message: "This request has already been decided." };
    await admin.from("task_events").insert({ task_id: task.id, user_id: userId, type: "approval_declined", actor: "user", data: { approval_id: approvalId, action: approval.action } });
    await admin.from("task_messages").insert({
      task_id: task.id,
      user_id: userId,
      role: "system",
      content: `You declined: "${approval.summary}". Nothing was done.`,
      metadata: { kind: "approval", decision: "declined" },
    });
    await backToPlan(userId, task.id, task.state, "approval_declined", "user", approval.action);
    return { ok: true };
  }

  // Approve: the DB trigger re-checks expiry and the forward-only status rule.
  const { data: approved, error } = await admin
    .from("task_approvals")
    .update({ status: "approved" })
    .eq("id", approvalId)
    .eq("status", "pending")
    .select("id");
  if (error || !approved?.length) {
    return { ok: false, code: "CONFLICT", message: "This request couldn't be approved. It may have expired or already been decided." };
  }
  if (approval.step_id) {
    await admin
      .from("task_steps")
      .update({ status: "done", result: { approval_id: approvalId } })
      .eq("id", approval.step_id)
      .eq("user_id", userId)
      .eq("status", "pending");
  }
  await admin.from("task_events").insert({ task_id: task.id, user_id: userId, type: "approval_granted", actor: "user", data: { approval_id: approvalId, action: approval.action } });
  await admin.from("task_messages").insert({
    task_id: task.id,
    user_id: userId,
    role: "system",
    content: `You approved: "${approval.summary}".`,
    metadata: { kind: "approval", decision: "approved" },
  });
  if (task.state === "AWAITING_APPROVAL") {
    await transitionTask({
      taskId: task.id,
      userId,
      from: "AWAITING_APPROVAL",
      to: "APPROVED",
      actor: "user",
      type: "approval_granted",
      context: { hasValidApproval: true },
    });
  }

  // Try to carry out the approved action now: the gated step in the SAME plan
  // as the approval step. The execution engine re-checks everything; if SwaDe
  // can't perform it yet, the attempt is refused and audited, and nothing happens.
  const supabase = await createSupabaseServerClient();
  if (!approval.step_id) return { ok: true };
  const { data: approveStep } = await supabase.from("task_steps").select("plan_id").eq("id", approval.step_id).maybeSingle();
  if (!approveStep) return { ok: true };
  const { data: gated } = await supabase
    .from("task_steps")
    .select("id")
    .eq("plan_id", approveStep.plan_id)
    .eq("action_kind", approval.action)
    .eq("status", "pending")
    .neq("kind", "approve")
    .order("position")
    .limit(1)
    .maybeSingle();
  if (gated) await executeStep(userId, gated.id);
  return { ok: true };
}
