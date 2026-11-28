import type { QuickRead } from "@/domain/intents/quick-classifier";
import { INTENT_LABELS } from "@/domain/intents/catalog";

const MAX = 80;

function truncate(s: string, max = MAX): string {
  const clean = s.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[.,;:!?-]+$/, "")}…`;
}

/**
 * A short, human title for the sidebar. Built from the quick read when it is
 * confident about the service; otherwise the user's own words.
 */
export function deriveTaskTitle(request: string, read: QuickRead): string {
  if (read.category && read.confidence !== "low") {
    const base = read.intent === "get_quotations" ? `Quotes: ${read.category.label}` : read.category.label;
    const when = read.detected.timing ? ` · ${read.detected.timing}` : "";
    return truncate(`${base}${when}`);
  }
  if (read.intent !== "general_research" && read.intent !== "unsupported" && read.confidence !== "low") {
    return truncate(`${INTENT_LABELS[read.intent]}: ${request}`);
  }
  return truncate(request);
}
