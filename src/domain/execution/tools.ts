import type { ActionKind } from "@/domain/approvals/risk";
import { buildQuotationBrief } from "@/domain/plans/brief";
import { CAPABILITIES, type StepKind } from "@/domain/plans/capabilities";
import type { ExtractedRequirements } from "@/domain/ai/turn-schema";

/**
 * Tool registry (spec § 14). One tool per step kind that can run.
 *
 * `implemented: true` only for tools that genuinely work. External tools are
 * declared (so plans and audits can name them) but refuse to run until their
 * integration exists. A unit test enforces: capability "available" ⇔ tool implemented.
 *
 * Tools here are pure functions of the task's confirmed data, with no I/O.
 * External tools will get an async I/O adapter when they're built.
 */

export interface ToolContext {
  category: string | null;
  requirements: ExtractedRequirements;
}

export interface ToolDefinition {
  id: string;
  name: string;
  stepKind: StepKind;
  action: ActionKind | null;
  implemented: boolean;
  /** "internal": SwaDe's own data only; "external": contacts a third party. */
  scope: "internal" | "external";
  run?: (ctx: ToolContext) => Record<string, unknown>;
}

export const TOOLS: readonly ToolDefinition[] = [
  {
    id: "record_requirements",
    name: "Record confirmed requirements",
    stepKind: "confirm_requirements",
    action: "organize_information",
    implemented: true,
    scope: "internal",
    run: (ctx) => ({ requirements: ctx.requirements }),
  },
  {
    id: "prepare_brief",
    name: "Prepare quotation brief",
    stepKind: "prepare_brief",
    action: "prepare_quotation_request",
    implemented: true,
    scope: "internal",
    run: (ctx) => ({ brief: buildQuotationBrief(ctx.category, ctx.requirements) }),
  },
  {
    id: "safeguard_check",
    name: "Check safeguards for errands",
    stepKind: "check_support",
    action: "organize_information",
    implemented: true,
    scope: "internal",
    run: () => ({ note: "Valuable items need a named handover and photo confirmation at pickup and drop." }),
  },
  // External tools: declared, not implemented. They refuse to run.
  { id: "search_providers", name: "Search providers", stepKind: "find_providers", action: "search", implemented: false, scope: "external" },
  { id: "compare_options", name: "Compare options", stepKind: "compare_options", action: "compare", implemented: false, scope: "external" },
  { id: "send_quotation_requests", name: "Send quotation requests", stepKind: "send_requests", action: "send_quotation_request", implemented: false, scope: "external" },
  { id: "collect_quotes", name: "Collect quotes", stepKind: "collect_quotes", action: null, implemented: false, scope: "external" },
  { id: "book_provider", name: "Book provider", stepKind: "book", action: "confirm_paid_booking", implemented: false, scope: "external" },
  { id: "arrange_errand", name: "Arrange pickup", stepKind: "arrange", action: "purchase_commitment", implemented: false, scope: "external" },
  { id: "track_job", name: "Track job", stepKind: "track", action: null, implemented: false, scope: "external" },
  { id: "confirm_completion", name: "Confirm completion", stepKind: "confirm_completion", action: null, implemented: false, scope: "internal" },
  { id: "collect_feedback", name: "Collect feedback", stepKind: "feedback", action: null, implemented: false, scope: "internal" },
  // Approval steps are not tools: they are resolved by the user's decision.
];

export function toolFor(kind: StepKind): ToolDefinition | null {
  return TOOLS.find((t) => t.stepKind === kind) ?? null;
}

/** Steps SwaDe runs automatically: available, implemented, internal, no approval needed. */
export function isAutoRunnable(kind: StepKind, requiresApproval: boolean): boolean {
  const tool = toolFor(kind);
  return Boolean(tool?.implemented && tool.scope === "internal" && !requiresApproval && CAPABILITIES[kind].availability === "available");
}
