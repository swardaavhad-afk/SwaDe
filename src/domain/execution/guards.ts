import { approvalCovers, type ActionKind, type ApprovalRecord, type ApprovalStatus } from "@/domain/approvals/risk";
import type { Availability } from "@/domain/plans/capabilities";
import { TERMINAL_STATES, type TaskState } from "@/domain/tasks/states";

/**
 * Pure execution gate. The executor calls this immediately before running a
 * tool; every refusal reason is recorded in the audit log. Nothing runs
 * unless every check passes.
 */

export type ExecutionRefusal =
  | "PLAN_SUPERSEDED"
  | "TASK_CLOSED"
  | "TASK_NOT_READY"
  | "STEP_NOT_PENDING"
  | "DEPENDENCIES_NOT_DONE"
  | "CAPABILITY_UNAVAILABLE"
  | "TOOL_NOT_IMPLEMENTED"
  | "APPROVAL_REQUIRED"
  | "APPROVAL_INVALID"
  | "RATE_LIMITED";

export interface ExecutionCheckInput {
  /** Steps of superseded plan versions must never run. */
  planActive: boolean;
  taskState: TaskState;
  step: {
    status: string;
    availability: Availability;
    requiresApproval: boolean;
    actionKind: ActionKind | null;
    dependsOn: number[];
  };
  completedPositions: ReadonlySet<number>;
  toolImplemented: boolean;
  approval: ApprovalRecord | null;
  proposed: { userId: string; taskId: string; amountMinor: number | null };
  recentRuns: number;
  maxRunsPerHour: number;
  now: Date;
}

/** States in which plan steps may run. */
const EXECUTABLE_STATES: ReadonlySet<TaskState> = new Set(["PLANNED", "APPROVED", "EXECUTING"]);

export function checkExecution(i: ExecutionCheckInput): { ok: true } | { ok: false; reason: ExecutionRefusal } {
  if (!i.planActive) return { ok: false, reason: "PLAN_SUPERSEDED" };
  if (TERMINAL_STATES.has(i.taskState)) return { ok: false, reason: "TASK_CLOSED" };
  if (!EXECUTABLE_STATES.has(i.taskState)) return { ok: false, reason: "TASK_NOT_READY" };
  if (i.step.status !== "pending") return { ok: false, reason: "STEP_NOT_PENDING" };
  if (i.step.dependsOn.some((p) => !i.completedPositions.has(p))) return { ok: false, reason: "DEPENDENCIES_NOT_DONE" };
  if (i.step.availability !== "available") return { ok: false, reason: "CAPABILITY_UNAVAILABLE" };
  if (!i.toolImplemented) return { ok: false, reason: "TOOL_NOT_IMPLEMENTED" };
  if (i.recentRuns >= i.maxRunsPerHour) return { ok: false, reason: "RATE_LIMITED" };
  if (i.step.requiresApproval) {
    if (!i.approval) return { ok: false, reason: "APPROVAL_REQUIRED" };
    if (!i.step.actionKind) return { ok: false, reason: "APPROVAL_INVALID" };
    const covers = approvalCovers(
      i.approval,
      { ...i.proposed, action: i.step.actionKind },
      i.now,
    );
    if (!covers.ok) return { ok: false, reason: "APPROVAL_INVALID" };
  }
  return { ok: true };
}

/** Mirrors the DB trigger on task_approvals (forward-only status changes). */
const APPROVAL_TRANSITIONS: Record<ApprovalStatus, readonly ApprovalStatus[]> = {
  pending: ["approved", "declined", "expired", "revoked"],
  approved: ["consumed", "expired", "revoked"],
  declined: [],
  expired: [],
  revoked: [],
  consumed: [],
};

export function canMoveApproval(from: ApprovalStatus, to: ApprovalStatus): boolean {
  return APPROVAL_TRANSITIONS[from].includes(to);
}

/** A pending approval the user can still act on. */
export function isDecidable(a: { status: ApprovalStatus; expiresAt: Date }, now: Date = new Date()): boolean {
  return a.status === "pending" && a.expiresAt.getTime() > now.getTime();
}

/** Default lifetime of an approval request, by risk. Shorter for riskier actions. */
export function approvalLifetimeMs(risk: "low" | "medium" | "high"): number {
  return risk === "high" ? 24 * 60 * 60 * 1000 : 3 * 24 * 60 * 60 * 1000;
}
