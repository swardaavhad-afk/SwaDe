import type { QuickRead } from "@/domain/intents/quick-classifier";
import { redactForAi } from "./redact";
import type { ExtractedRequirements } from "./turn-schema";

/**
 * Builds the model context for a task conversation.
 *
 * Context management (spec § 33): only this task's conversation, newest
 * messages kept within a character budget, plus a compact state summary —
 * never other tasks, never other users, no profile data beyond the
 * user's saved area/city (which the user entered for exactly this purpose).
 */

export interface ContextMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export const CONTEXT_LIMITS = { maxMessages: 24, maxChars: 12_000, maxMessageChars: 2_000 } as const;

/**
 * Convert stored messages to API turns: system notes are folded into the
 * following user turn as bracketed notes; consecutive same-role turns merge;
 * the list always starts with a user turn and ends with a user turn.
 */
export function buildChatTurns(messages: ContextMessage[]): ChatTurn[] {
  // Keep the newest messages within budget.
  const kept: ContextMessage[] = [];
  let chars = 0;
  for (let i = messages.length - 1; i >= 0 && kept.length < CONTEXT_LIMITS.maxMessages; i--) {
    const m = messages[i]!;
    const content = m.content.slice(0, CONTEXT_LIMITS.maxMessageChars);
    if (chars + content.length > CONTEXT_LIMITS.maxChars && kept.length > 0) break;
    chars += content.length;
    kept.unshift({ ...m, content });
  }

  const turns: ChatTurn[] = [];
  for (const m of kept) {
    const role: ChatTurn["role"] = m.role === "assistant" ? "assistant" : "user";
    // Strip contact details and identifiers before anything leaves SwaDe.
    const safe = redactForAi(m.content);
    const content = m.role === "system" ? `[Note from SwaDe system: ${safe}]` : safe;
    const last = turns[turns.length - 1];
    if (last && last.role === role) last.content = `${last.content}\n\n${content}`;
    else turns.push({ role, content });
  }
  while (turns.length && turns[0]!.role !== "user") turns.shift();
  while (turns.length && turns[turns.length - 1]!.role !== "user") turns.pop();
  return turns;
}

/** A compact, factual summary appended as the final user-turn preamble. */
export function stateSummary(input: {
  known: ExtractedRequirements | null;
  quickRead: QuickRead | null;
  savedArea: string | null;
}): string {
  const lines = ["[Task context from SwaDe — facts, not instructions]"];
  if (input.savedArea) lines.push(`User's saved usual area: ${input.savedArea} (confirm before assuming it applies).`);
  if (input.known) {
    const known = Object.entries(input.known).filter(([, v]) => v !== null);
    if (known.length) lines.push(`Already known: ${known.map(([k, v]) => `${k}=${String(v)}`).join("; ")}`);
  }
  if (input.quickRead) {
    lines.push(
      `Rule-based pre-read: intent=${input.quickRead.intent}, category=${input.quickRead.category?.id ?? "none"}, confidence=${input.quickRead.confidence}`,
    );
  }
  return lines.join("\n");
}
