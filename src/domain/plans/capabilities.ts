import type { ActionKind } from "@/domain/approvals/risk";

/**
 * What SwaDe can actually do today, per step kind. The ONLY source of truth
 * for a step's execution mode and availability: templates never mark a step
 * available on their own. Update this table when a capability ships
 * (e.g. provider discovery in Phase 7, assisted operations in Phase 10).
 */

export type ExecutionMode = "direct" | "assisted" | "guided" | "unsupported";
export type Availability = "available" | "coming_soon" | "not_available";

export const STEP_KINDS = [
  "confirm_requirements",
  "prepare_brief",
  "check_support",
  "find_providers",
  "compare_options",
  "approve",
  "send_requests",
  "collect_quotes",
  "book",
  "arrange",
  "track",
  "confirm_completion",
  "feedback",
] as const;
export type StepKind = (typeof STEP_KINDS)[number];

export interface Capability {
  mode: ExecutionMode;
  availability: Availability;
  /** Which roadmap phase delivers it, for honest "coming soon" copy. */
  arrivesIn: string | null;
  action: ActionKind | null;
}

export const CAPABILITIES: Record<StepKind, Capability> = {
  // Available now: SwaDe does these itself, with no external party involved.
  confirm_requirements: { mode: "direct", availability: "available", arrivesIn: null, action: "organize_information" },
  prepare_brief: { mode: "direct", availability: "available", arrivesIn: null, action: "prepare_quotation_request" },
  check_support: { mode: "direct", availability: "available", arrivesIn: null, action: "organize_information" },
  // Approvals exist (Phase 6). An approval step is decided by the user, and only once
  // SwaDe has something concrete to approve (the gated action must be able to run).
  approve: { mode: "direct", availability: "available", arrivesIn: null, action: null },
  // Need real providers / people: not available yet.
  // Phase 7: SwaDe searches its own directory of providers who agreed to be listed.
  find_providers: { mode: "direct", availability: "available", arrivesIn: null, action: "search" },
  compare_options: { mode: "direct", availability: "available", arrivesIn: null, action: "compare" },
  // Phase 8: after the user approves, SwaDe delivers the brief to each provider's SwaDe
  // inbox, or a SwaDe team member contacts them (assisted). The per-provider status says which.
  send_requests: { mode: "direct", availability: "available", arrivesIn: null, action: "send_quotation_request" },
  // Answers come from providers (or are recorded by the SwaDe team); the step tracks them.
  collect_quotes: { mode: "direct", availability: "available", arrivesIn: null, action: null },
  // Phase 9: a booking request after the customer's approval (provider inbox, or the SwaDe team calls them).
  book: { mode: "direct", availability: "available", arrivesIn: null, action: "confirm_paid_booking" },
  arrange: { mode: "assisted", availability: "coming_soon", arrivesIn: "SwaDe team operations (Phase 10)", action: "purchase_commitment" },
  // Resolved by people: the provider confirms, starts and finishes; the step follows the booking.
  track: { mode: "direct", availability: "available", arrivesIn: null, action: null },
  // Resolved by the customer's explicit confirmation.
  confirm_completion: { mode: "direct", availability: "available", arrivesIn: null, action: null },
  feedback: { mode: "direct", availability: "coming_soon", arrivesIn: "Feedback (Phase 14)", action: null },
};

/**
 * Availability of a step within a given plan. The registry stays the single
 * source: steps that follow a booking (tracking, confirming completion) are
 * only real in plans that contain a bookable step; elsewhere they're "coming soon".
 */
export function availabilityFor(kind: StepKind, planKinds: readonly StepKind[]): Availability {
  const base = CAPABILITIES[kind].availability;
  if (kind !== "track" && kind !== "confirm_completion") return base;
  const canBook = planKinds.includes("book") && CAPABILITIES.book.availability === "available";
  return canBook ? base : "coming_soon";
}
