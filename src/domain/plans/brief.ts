import { SERVICE_CATEGORIES } from "@/domain/intents/catalog";
import type { ExtractedRequirements } from "@/domain/ai/turn-schema";

/**
 * A standard quotation brief built from the task's confirmed requirements.
 * Deterministic: it contains only what the user provided, so every provider
 * can quote against the same scope. It is NOT sent anywhere by this phase.
 */
export function buildQuotationBrief(category: string | null, req: ExtractedRequirements): string {
  const service = SERVICE_CATEGORIES.find((c) => c.id === category)?.label ?? "Service";
  const lines = [`Quotation request: ${service}`];
  if (req.location) lines.push(`Location: ${req.location}`);
  if (req.scope) lines.push(`Work needed: ${req.scope}`);
  if (req.timing) lines.push(`Preferred timing: ${req.timing}`);
  if (req.budget_inr) lines.push(`Budget: up to ₹${req.budget_inr.toLocaleString("en-IN")}`);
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
