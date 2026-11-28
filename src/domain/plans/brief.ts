import type { ExtractedRequirements } from "@/domain/ai/turn-schema";

/**
 * A standard quotation brief built from the task's confirmed requirements.
 * Deterministic: it contains only what the user provided, so every provider
 * can quote against the same scope. It is sent to providers only after the
 * user approves (Phase 8), and the budget only if the user chooses to share it.
 */
export function buildQuotationBrief(
  serviceLabel: string | null,
  req: ExtractedRequirements,
  detailLines: string[] = [],
  opts: { includeBudget?: boolean } = {},
): string {
  const includeBudget = opts.includeBudget ?? true;
  const lines = [`Quotation request: ${serviceLabel ?? "Service"}`];
  if (req.location) lines.push(`Location: ${req.location}`);
  if (req.scope) lines.push(`Work needed: ${req.scope}`);
  if (req.timing) lines.push(`Preferred timing: ${req.timing}`);
  if (req.budget_inr && includeBudget) lines.push(`Budget: up to ₹${req.budget_inr.toLocaleString("en-IN")}`);
  lines.push(...detailLines);
  lines.push(
    "",
    "Please include in your quote:",
    "- Total price, with labour and materials shown separately",
    "- What is included and what is not",
    "- Materials or brands you would use",
    "- When you can start and how long it will take",
    "- Warranty or guarantee on the work",
    "- How long this quote is valid",
  );
  return lines.join("\n");
}
