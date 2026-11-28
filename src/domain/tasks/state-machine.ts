import { TERMINAL_STATES, type TaskActor, type TaskState } from "./states";

/**
 * Allowed transitions. Anything not listed is rejected.
 *
 * Design notes:
 * - AWAITING_APPROVAL → APPROVED is only possible for the user (see guards).
 * - Reaching COMPLETED requires completion evidence or explicit user confirmation.
 * - REQUIRES_HUMAN lets an operator route a task back into the normal flow,
 *   but the same guards still apply (an operator cannot approve on the user's behalf).
 * - FAILED is not terminal: the task can be retried or cancelled, so a failure
 *   is never silently converted into a success.
 */
export const TRANSITIONS: Readonly<Record<TaskState, readonly TaskState[]>> = {
  CREATED: ["UNDERSTANDING", "CANCELLED"],
  UNDERSTANDING: ["NEEDS_INFORMATION", "PLANNED", "UNSUPPORTED", "REQUIRES_HUMAN", "FAILED", "CANCELLED"],
  NEEDS_INFORMATION: ["UNDERSTANDING", "CANCELLED"],
  PLANNED: ["DISCOVERY", "AWAITING_APPROVAL", "EXECUTING", "REQUIRES_HUMAN", "CANCELLED"],
  DISCOVERY: ["OPTIONS_READY", "NEEDS_INFORMATION", "REQUIRES_HUMAN", "FAILED", "CANCELLED"],
  // → PLANNED: the customer asks more providers (a new plan version: fresh search, new approval).
  OPTIONS_READY: ["AWAITING_APPROVAL", "DISCOVERY", "NEEDS_INFORMATION", "PLANNED", "CANCELLED"],
  // Declining returns to OPTIONS_READY (when choosing between options) or PLANNED (approving a plan step).
  AWAITING_APPROVAL: ["APPROVED", "OPTIONS_READY", "PLANNED", "CANCELLED"],
  APPROVED: ["EXECUTING", "CANCELLED"],
  EXECUTING: ["WAITING_FOR_PROVIDER", "CONFIRMED", "COMPLETED", "REQUIRES_HUMAN", "FAILED", "CANCELLED"],
  WAITING_FOR_PROVIDER: ["CONFIRMED", "OPTIONS_READY", "PLANNED", "REQUIRES_HUMAN", "FAILED", "CANCELLED"],
  // → OPTIONS_READY: the booking was cancelled (by either side); the customer can choose another quote.
  CONFIRMED: ["IN_PROGRESS", "AWAITING_APPROVAL", "OPTIONS_READY", "REQUIRES_HUMAN", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED", "REQUIRES_HUMAN", "FAILED"],
  REQUIRES_HUMAN: [
    "UNDERSTANDING",
    "NEEDS_INFORMATION",
    "PLANNED",
    "DISCOVERY",
    "OPTIONS_READY",
    "AWAITING_APPROVAL",
    "WAITING_FOR_PROVIDER",
    "CONFIRMED",
    "IN_PROGRESS",
    "COMPLETED",
    "UNSUPPORTED",
    "FAILED",
    "CANCELLED",
  ],
  FAILED: ["UNDERSTANDING", "PLANNED", "REQUIRES_HUMAN", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
  UNSUPPORTED: [],
};

export interface TransitionContext {
  actor: TaskActor;
  /** A valid, unexpired approval record exists for the pending action. */
  hasValidApproval?: boolean;
  /** Completion evidence was recorded (operator upload, provider confirmation, integration callback). */
  hasCompletionEvidence?: boolean;
  /** The user explicitly confirmed the task was completed. */
  userConfirmedCompletion?: boolean;
}

export type TransitionResult =
  | { ok: true; from: TaskState; to: TaskState }
  | { ok: false; from: TaskState; to: TaskState; reason: TransitionErrorCode; message: string };

export type TransitionErrorCode =
  | "TERMINAL_STATE"
  | "NOT_ALLOWED"
  | "APPROVAL_REQUIRED"
  | "ACTOR_NOT_PERMITTED"
  | "COMPLETION_UNVERIFIED";

function fail(from: TaskState, to: TaskState, reason: TransitionErrorCode, message: string): TransitionResult {
  return { ok: false, from, to, reason, message };
}

/**
 * Validate a state transition. Pure function: callers persist the change and
 * write a task_event only when this returns ok.
 */
export function checkTransition(from: TaskState, to: TaskState, ctx: TransitionContext): TransitionResult {
  if (TERMINAL_STATES.has(from)) {
    return fail(from, to, "TERMINAL_STATE", `Task is already ${from} and cannot change.`);
  }
  if (!TRANSITIONS[from].includes(to)) {
    return fail(from, to, "NOT_ALLOWED", `Transition ${from} → ${to} is not allowed.`);
  }

  // Approval can only ever be granted by the user, and only with a recorded approval.
  if (to === "APPROVED") {
    if (ctx.actor !== "user") {
      return fail(from, to, "ACTOR_NOT_PERMITTED", "Only the user can approve an action.");
    }
    if (!ctx.hasValidApproval) {
      return fail(from, to, "APPROVAL_REQUIRED", "A valid approval record is required.");
    }
  }

  // Leaving AWAITING_APPROVAL for anything but APPROVED is a decline/cancel: the
  // AI must not be able to sidestep the approval by routing around it.
  if (from === "AWAITING_APPROVAL" && ctx.actor === "ai" && to !== "CANCELLED") {
    return fail(from, to, "ACTOR_NOT_PERMITTED", "The assistant cannot resolve a pending approval.");
  }

  // Asking more providers (back to the plan after requests went out) is the
  // customer's call alone: nobody else may widen who gets contacted.
  if (to === "PLANNED" && (from === "WAITING_FOR_PROVIDER" || from === "OPTIONS_READY") && ctx.actor !== "user") {
    return fail(from, to, "ACTOR_NOT_PERMITTED", "Only the customer can ask more providers.");
  }

  // Executing straight from PLANNED is only for steps that need no approval;
  // the execution layer passes hasValidApproval=true when the step is low-risk
  // or an approval is on record.
  if (from === "PLANNED" && to === "EXECUTING" && !ctx.hasValidApproval) {
    return fail(from, to, "APPROVAL_REQUIRED", "Execution requires approval or a low-risk step.");
  }

  if (to === "COMPLETED") {
    if (ctx.actor === "ai") {
      return fail(from, to, "ACTOR_NOT_PERMITTED", "The assistant cannot mark a task completed.");
    }
    if (!ctx.hasCompletionEvidence && !ctx.userConfirmedCompletion) {
      return fail(from, to, "COMPLETION_UNVERIFIED", "Completion must be verified before closing the task.");
    }
  }

  return { ok: true, from, to };
}

export function canTransition(from: TaskState, to: TaskState, ctx: TransitionContext): boolean {
  return checkTransition(from, to, ctx).ok;
}
