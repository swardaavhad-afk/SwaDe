import { INTENT_REQUIREMENTS, type Intent, type RequiredField } from "@/domain/intents/catalog";
import type { TaskState } from "@/domain/tasks/states";
import { checkReply, SAFE_FALLBACK_REPLY, sanitizeReply } from "./reply-guard";
import { EMPTY_REQUIREMENTS, type AssistantTurn, type ExtractedRequirements } from "./turn-schema";

/**
 * Pure decision logic for one assistant turn: merges what the model extracted
 * with what was already known, computes what's still missing (in code, not by
 * the model), picks the target state and validates the reply.
 */

export function mergeRequirements(prev: ExtractedRequirements | null, next: ExtractedRequirements): ExtractedRequirements {
  const base = prev ?? EMPTY_REQUIREMENTS;
  const out = { ...base };
  for (const key of Object.keys(EMPTY_REQUIREMENTS) as (keyof ExtractedRequirements)[]) {
    const v = next[key];
    const usable = typeof v === "string" ? v.trim().length > 0 : typeof v === "number" ? Number.isFinite(v) && v > 0 : false;
    if (usable) (out as Record<string, unknown>)[key] = typeof v === "string" ? v.trim().slice(0, 300) : v;
  }
  return out;
}

const FIELD_TO_REQ: Record<RequiredField, keyof ExtractedRequirements> = {
  location: "location",
  timing: "timing",
  scope: "scope",
  pickup_address: "pickup_address",
  drop_address: "drop_address",
  budget: "budget_inr",
};

export function missingFields(intent: Intent, req: ExtractedRequirements): RequiredField[] {
  return INTENT_REQUIREMENTS[intent].filter((f) => req[FIELD_TO_REQ[f]] === null);
}

export interface TurnOutcome {
  intent: Intent;
  category: string | null;
  requirements: ExtractedRequirements;
  missing: RequiredField[];
  requirementsComplete: boolean;
  /** States to pass through, in order, from the current state. Empty = no change. */
  transitions: TaskState[];
  reply: string;
  replyGuarded: boolean;
  guardReasons: string[];
  supported: boolean;
}

/**
 * From the current state, which transitions express the outcome?
 * Allowed paths (see state-machine.ts):
 *   CREATED → UNDERSTANDING → NEEDS_INFORMATION
 *   NEEDS_INFORMATION → UNDERSTANDING (→ NEEDS_INFORMATION again if still missing)
 *   UNDERSTANDING stays when requirements are complete (Phase 5 plans from here).
 * The model never closes a task: "unsupported" keeps it open with an explanation.
 */
export function planTransitions(current: TaskState, missing: RequiredField[]): TaskState[] {
  const path: TaskState[] = [];
  let s: TaskState = current;
  if (s === "CREATED" || s === "NEEDS_INFORMATION") {
    path.push("UNDERSTANDING");
    s = "UNDERSTANDING";
  }
  if (s === "UNDERSTANDING" && missing.length > 0) path.push("NEEDS_INFORMATION");
  return path;
}

export function decideTurn(input: {
  currentState: TaskState;
  previous: ExtractedRequirements | null;
  turn: AssistantTurn;
  userTexts: string[];
}): TurnOutcome {
  const { turn } = input;
  const requirements = mergeRequirements(input.previous, turn.requirements);
  const intent: Intent = turn.supported ? turn.intent : "unsupported";
  const missing = turn.supported ? missingFields(turn.intent, requirements) : [];

  let reply = sanitizeReply(turn.reply);
  const guard = checkReply(reply, input.userTexts);
  if (!guard.ok || reply.length === 0) reply = SAFE_FALLBACK_REPLY;

  return {
    intent,
    category: turn.category,
    requirements,
    missing,
    requirementsComplete: turn.supported && missing.length === 0,
    transitions: turn.supported ? planTransitions(input.currentState, missing) : [],
    reply,
    replyGuarded: !guard.ok,
    guardReasons: guard.reasons,
    supported: turn.supported,
  };
}
