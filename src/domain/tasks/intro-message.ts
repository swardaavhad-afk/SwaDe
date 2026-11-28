import { FIELD_LABELS, INTENT_LABELS } from "@/domain/intents/catalog";
import type { QuickRead } from "@/domain/intents/quick-classifier";

/**
 * Plain-text version of SwaDe's first reply on a new task, built from the
 * rule-based quick read. The UI renders a richer card from the metadata; this
 * text is the accessible fallback and what later AI context will see.
 * It never claims anything has been searched, contacted or booked.
 */
export function buildIntroMessage(read: QuickRead): string {
  if (read.intent === "unsupported") {
    return "This isn't something SwaDe can help with, so I've closed this request. If I've misunderstood, start a new task and describe it differently.";
  }
  const lines: string[] = [];
  const service = read.category ? ` (${read.category.label})` : "";
  lines.push(`I've saved your request. It looks like: ${INTENT_LABELS[read.intent]}${service}.`);

  const noted: string[] = [];
  if (read.detected.timing) noted.push(`timing: ${read.detected.timing}`);
  if (read.detected.location) noted.push(`location: ${read.detected.location}`);
  if (read.detected.budgetInr) noted.push(`budget: up to ₹${read.detected.budgetInr.toLocaleString("en-IN")}`);
  if (read.detected.quantity) noted.push(`${read.detected.quantity} options wanted`);
  if (noted.length) lines.push(`Noted: ${noted.join(", ")}.`);

  if (read.missing.length) {
    lines.push(`To get started, SwaDe will need: ${read.missing.map((f) => FIELD_LABELS[f].toLowerCase()).join("; ")}.`);
    lines.push("Add them with \"Add the missing details\" on this task, or write them below.");
  }
  lines.push("Nothing has been sent to any provider.");
  return lines.join("\n");
}
