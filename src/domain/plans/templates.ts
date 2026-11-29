import { requiresApproval, riskOf, type RiskLevel } from "@/domain/approvals/risk";
import type { Intent } from "@/domain/intents/catalog";
import { CAPABILITIES, type Availability, type ExecutionMode, type StepKind, availabilityFor } from "./capabilities";

/**
 * Deterministic plan templates per intent. The AI never invents steps.
 * Execution mode, availability, risk and approval come from the capability
 * registry and the central risk table, never from the template text.
 */

export interface PlanStepDraft {
  position: number;
  kind: StepKind;
  title: string;
  description: string;
  actionKind: string | null;
  risk: RiskLevel | null;
  requiresApproval: boolean;
  executionMode: ExecutionMode;
  availability: Availability;
  status: "pending";
  dependsOn: number[];
  result: Record<string, unknown> | null;
}

export interface PlanDraft {
  template: string;
  steps: PlanStepDraft[];
}

interface StepSpec {
  kind: StepKind;
  title: string;
  description: string;
  /** Override the capability's action (e.g. approval steps gate a specific action). */
  gates?: Parameters<typeof riskOf>[0];
}

const TEMPLATES: Partial<Record<Intent, { id: string; steps: StepSpec[] }>> = {
  find_and_book: {
    id: "find_and_book_v2",
    steps: [
      { kind: "confirm_requirements", title: "Confirm what you need", description: "The service, where, and when, as you described it." },
      { kind: "find_providers", title: "Find suitable providers", description: "Look for providers who serve your area, with the source of every detail shown." },
      { kind: "compare_options", title: "Compare options", description: "Line up the options side by side so you can choose." },
      { kind: "approve", title: "Pick providers to ask", description: "You choose which providers receive your request, and approve sending it.", gates: "send_quotation_request" },
      { kind: "send_requests", title: "Ask the providers you picked", description: "SwaDe sends your request and records every reply." },
      { kind: "collect_quotes", title: "Compare their replies", description: "Line up price, what's included, timing and warranty." },
      { kind: "approve", title: "Your choice and approval", description: "You pick a provider and approve before anything is booked.", gates: "confirm_paid_booking" },
      { kind: "book", title: "Book the provider", description: "Confirm the booking with the provider you chose." },
      { kind: "track", title: "Track the visit", description: "Follow up on timing and any changes." },
      { kind: "confirm_completion", title: "Confirm it's done", description: "You confirm the work was completed." },
      { kind: "feedback", title: "Share feedback", description: "Rate how it went." },
    ],
  },
  get_quotations: {
    id: "get_quotations_v1",
    steps: [
      { kind: "confirm_requirements", title: "Confirm the scope", description: "What needs doing, where, and when." },
      { kind: "prepare_brief", title: "Prepare a quotation brief", description: "One standard brief so every provider quotes for the same work." },
      { kind: "find_providers", title: "Find providers to ask", description: "Choose suitable providers in your area." },
      { kind: "approve", title: "Approve sending the brief", description: "You approve which providers receive your brief and details.", gates: "send_quotation_request" },
      { kind: "send_requests", title: "Send quotation requests", description: "Send the brief to the providers you approved." },
      { kind: "collect_quotes", title: "Collect and compare quotes", description: "Line up cost, scope, materials, timing, exclusions and warranty." },
      { kind: "approve", title: "Choose a quote", description: "You pick a quote and approve the next step.", gates: "contractual_commitment" },
      { kind: "track", title: "Coordinate the work", description: "Follow up on scheduling and progress." },
      { kind: "confirm_completion", title: "Confirm it's done", description: "You confirm the work was completed." },
    ],
  },
  arrange_task: {
    id: "arrange_task_v1",
    steps: [
      { kind: "confirm_requirements", title: "Confirm pickup and drop", description: "Where to collect, where to deliver, and when." },
      { kind: "check_support", title: "Check safeguards", description: "Note anything that needs extra care or proof of handover." },
      { kind: "find_providers", title: "Find a pickup partner", description: "Find a suitable delivery or errand provider." },
      { kind: "approve", title: "Approve the cost", description: "You see the real cost and approve before anything is arranged.", gates: "purchase_commitment" },
      { kind: "arrange", title: "Arrange the pickup", description: "Book the pickup and share only the details needed." },
      { kind: "track", title: "Track the delivery", description: "Follow the pickup through to handover." },
      { kind: "confirm_completion", title: "Confirm delivery", description: "You confirm the item arrived." },
    ],
  },
  plan_event: {
    id: "plan_event_v1",
    steps: [
      { kind: "confirm_requirements", title: "Confirm the event details", description: "Where, when, how many people, and your budget." },
      { kind: "prepare_brief", title: "Prepare a vendor brief", description: "One brief for caterers, decorators and other vendors." },
      { kind: "find_providers", title: "Find vendors", description: "Find suitable vendors for what you need." },
      { kind: "approve", title: "Approve contacting vendors", description: "You approve which vendors receive your brief.", gates: "send_quotation_request" },
      { kind: "collect_quotes", title: "Collect and compare quotes", description: "Compare vendor quotes against your budget." },
      { kind: "approve", title: "Approve bookings", description: "You approve each vendor booking and payment.", gates: "confirm_paid_booking" },
      { kind: "track", title: "Coordinate on the day", description: "Keep vendors on schedule." },
    ],
  },
};

export function isPlannable(intent: Intent | null): intent is Intent {
  return intent !== null && TEMPLATES[intent] !== undefined;
}

/** Steps come from the template alone; results are produced later by the execution engine's tools. */
export function buildPlan(intent: Intent): PlanDraft | null {
  const template = TEMPLATES[intent];
  if (!template) return null;

  const kinds = template.steps.map((s) => s.kind);
  const steps = template.steps.map((spec, i): PlanStepDraft => {
    const cap = CAPABILITIES[spec.kind];
    const availability = availabilityFor(spec.kind, kinds); // registry decides (e.g. tracking only where booking exists)
    const action = spec.gates ?? cap.action;
    const risk = action ? riskOf(action) : null;
    // Approval steps always require approval; others follow the central risk table.
    const needsApproval = spec.kind === "approve" ? true : action ? requiresApproval(action) : false;

    // Every step starts pending. Steps SwaDe can do itself are then run by the
    // execution engine (src/server/execution), which records each run in the audit log.
    const status: PlanStepDraft["status"] = "pending";
    const result: PlanStepDraft["result"] = null;

    return {
      position: i + 1,
      kind: spec.kind,
      title: spec.title,
      description: spec.description,
      actionKind: action,
      risk,
      requiresApproval: needsApproval,
      executionMode: cap.mode,
      availability,
      status,
      dependsOn: i === 0 ? [] : [i],
      result,
    };
  });

  return { template: template.id, steps };
}
