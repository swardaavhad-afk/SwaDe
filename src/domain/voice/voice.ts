import type { RequiredField } from "@/domain/intents/catalog";

/**
 * Phase 12: Hey SwaDe (native voice). Pure rules for turning a transcript into
 * a command for the EXISTING SwaDe services, strict confirmation parsing and
 * spoken wording. No AI here: new service requests go to the shared task
 * engine (rules or AI read, missing details, plan, search); this module only
 * routes the few voice commands that read or act on existing work.
 *
 * Language: messages and patterns are keyed by locale. English (India) ships
 * now; Hindi and Marathi are added by filling the same tables.
 */

export const VOICE_LOCALES = ["en-IN", "hi-IN", "mr-IN"] as const;
export type VoiceLocale = (typeof VOICE_LOCALES)[number];
/** Locales with complete voice support today (the app falls back to en-IN otherwise). */
export const SUPPORTED_VOICE_LOCALES: readonly VoiceLocale[] = ["en-IN"];

export function resolveLocale(v: unknown): VoiceLocale {
  return typeof v === "string" && (SUPPORTED_VOICE_LOCALES as readonly string[]).includes(v) ? (v as VoiceLocale) : "en-IN";
}

export type VoiceCommand =
  | { kind: "new_request"; text: string }
  | { kind: "status"; about: "booking" | "task" }
  | { kind: "quotes" }
  | { kind: "list" }
  | { kind: "reschedule" }
  | { kind: "cancel" }
  | { kind: "report_problem" }
  | { kind: "help" }
  | { kind: "unclear" };

/** "Hey SwaDe" and common recogniser spellings of it, at the start of an utterance. */
const WAKE = /^\s*(hey|hi|ok|okay)[\s,]+(swade|swa de|swaday|sway day|swayed|suede|swede|swadey)\b[\s,.!?]*/i;

export function stripWakePhrase(text: string): string {
  return text.replace(WAKE, "").trim();
}

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();

const PATTERNS: Record<"en-IN", { kind: Exclude<VoiceCommand["kind"], "new_request" | "unclear">; re: RegExp; about?: "booking" | "task" }[]> = {
  "en-IN": [
    { kind: "help", re: /^(help|what can you do|how does this work)\b/ },
    { kind: "report_problem", re: /\b(report (a |the )?(problem|issue)|complain|complaint|problem with (my|the) (service|booking|provider|visit)|(provider|plumber|electrician|technician|worker|cleaner) (didn't|did not|never) (come|turn up|show)|no show|work (wasn't|was not|isn't|is not) (done|finished|completed))\b/ },
    { kind: "reschedule", re: /\b(reschedule|change (the )?(time|date)|move (the |my )?(visit|appointment|booking)|(a )?(new|different) time|another time)\b/ },
    { kind: "cancel", re: /\bcancel\b/ },
    { kind: "quotes", re: /\b(quotes?|quotations?|prices? (did|have) .* (sent|given)|compare (the )?(prices|offers|providers))\b/ },
    { kind: "status", about: "booking", re: /\b(booking|appointment|visit)\b.*\b(status|happening|update|when|confirmed|time)\b|\b(status|happening|update|when)\b.*\b(booking|appointment|visit)\b/ },
    { kind: "status", about: "task", re: /\b(what'?s happening|what is happening|status|any update|progress|where are we|how is it going)\b/ },
    { kind: "list", re: /\b(my (tasks|requests)|show (me )?(my |all )?(tasks|requests)|list (my )?(tasks|requests))\b/ },
  ],
};

/** Route a transcript (wake phrase already stripped or not). Unknown intents are new service requests. */
export function routeUtterance(raw: string, locale: VoiceLocale = "en-IN"): VoiceCommand {
  const text = stripWakePhrase(raw);
  const n = norm(text);
  if (!n) return { kind: "unclear" };
  for (const p of PATTERNS[locale === "en-IN" ? "en-IN" : "en-IN"]) {
    if (p.re.test(n)) return p.kind === "status" ? { kind: "status", about: p.about ?? "task" } : ({ kind: p.kind } as VoiceCommand);
  }
  // Too short to be a service request ("hmm", "okay").
  if (n.split(" ").length < 2) return { kind: "unclear" };
  return { kind: "new_request", text };
}

export type Confirmation = "yes" | "no" | "unclear";

const YES = new Set(["yes", "yes please", "yes confirm", "confirm", "yes go ahead", "go ahead", "yes do it", "do it", "yeah confirm", "yes send it", "send it", "yes book it", "book it"]);
const NO = new Set(["no", "no thanks", "no thank you", "don't", "do not", "cancel", "stop", "not now", "no don't", "nope", "wait"]);

/**
 * Strict: only an unambiguous whole-utterance "yes" confirms. Anything mixed
 * ("yes but later", "yeah maybe") or unrecognised is unclear, and the app asks
 * again or needs a tap. Never infers consent from partial matches.
 */
export function parseConfirmation(raw: string): Confirmation {
  const n = norm(stripWakePhrase(raw)).replace(/^swade /, "");
  if (YES.has(n)) return "yes";
  if (NO.has(n)) return "no";
  return "unclear";
}

/** One spoken question per missing detail (the same details the web form asks for). */
export const FIELD_QUESTIONS: Record<"en-IN", Record<RequiredField, string>> = {
  "en-IN": {
    location: "Where do you need it? Tell me the area and city, for example Baner, Pune.",
    timing: "When do you need it? For example, tomorrow morning.",
    scope: "What exactly needs doing? Describe the problem or the size of the job.",
    pickup_address: "Where should it be picked up from?",
    drop_address: "Where should it be delivered?",
    budget: "Do you have a budget in mind? Say an amount in rupees, or say no budget.",
  },
};

export function questionFor(field: RequiredField, locale: VoiceLocale = "en-IN"): string {
  return FIELD_QUESTIONS[locale === "en-IN" ? "en-IN" : "en-IN"][field];
}

/** Spoken text must be short and plain (no markdown, symbols or URLs). */
export function speakable(text: string, max = 400): string {
  const t = text.replace(/https?:\/\/\S+/g, "").replace(/[*_#`>]/g, "").replace(/\s+/g, " ").trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

/** "No budget" style answers for the budget question. */
export function parseBudgetAnswer(raw: string): number | null | "none" {
  const n = norm(raw.replace(/(\d),(?=\d)/g, "$1")); // "2,000" → "2000" before normalising
  if (/\b(no|none|not sure|don't know|any)\b/.test(n) && !/\d/.test(n)) return "none";
  const m = n.match(/(\d+(?:\.\d+)?)\s*(k|thousand|lakh)?/);
  if (!m) return null;
  let v = Number(m[1]);
  if (m[2] === "k" || m[2] === "thousand") v *= 1000;
  if (m[2] === "lakh") v *= 100000;
  return Number.isFinite(v) && v >= 100 && v <= 10_000_000 ? Math.round(v) : null;
}
