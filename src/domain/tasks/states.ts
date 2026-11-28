/**
 * Task lifecycle states.
 *
 * The full product state machine is defined here, ahead of the task engine
 * (Phase 5), so every layer — database enum, API, UI badges — shares one
 * source of truth. See ARCHITECTURE.md § Task engine.
 */
export const TASK_STATES = [
  "CREATED",
  "UNDERSTANDING",
  "NEEDS_INFORMATION",
  "PLANNED",
  "DISCOVERY",
  "OPTIONS_READY",
  "AWAITING_APPROVAL",
  "APPROVED",
  "EXECUTING",
  "WAITING_FOR_PROVIDER",
  "CONFIRMED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
  "FAILED",
  "REQUIRES_HUMAN",
  "UNSUPPORTED",
] as const;

export type TaskState = (typeof TASK_STATES)[number];

/** States from which no further transition is possible. */
export const TERMINAL_STATES: ReadonlySet<TaskState> = new Set([
  "COMPLETED",
  "CANCELLED",
  "UNSUPPORTED",
]);

/** Who is attempting a state change. Used by transition guards. */
export type TaskActor = "user" | "system" | "ai" | "operator" | "provider";

/** Plain-language labels for user-facing UI. Never overstate progress. */
export const TASK_STATE_LABELS: Record<TaskState, string> = {
  CREATED: "Request received",
  UNDERSTANDING: "Understanding your request",
  NEEDS_INFORMATION: "Needs a few details",
  PLANNED: "Plan ready",
  DISCOVERY: "Looking for options",
  OPTIONS_READY: "Options ready for you",
  AWAITING_APPROVAL: "Waiting for your approval",
  APPROVED: "Approved by you",
  EXECUTING: "Working on it",
  WAITING_FOR_PROVIDER: "Waiting for the provider to respond",
  CONFIRMED: "Confirmed by the provider",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  FAILED: "Couldn't be completed",
  REQUIRES_HUMAN: "A SwaDe team member is reviewing",
  UNSUPPORTED: "Not something we can do yet",
};
