import {
  INTENT_REQUIREMENTS,
  SERVICE_CATEGORIES,
  type Intent,
  type RequiredField,
  type ServiceCategory,
} from "./catalog";

/**
 * Deterministic, rule-based first read of a request.
 *
 * Purpose:
 * 1. Give visitors an honest, instant preview before sign-in (no AI cost).
 * 2. Act as a cheap pre-classifier in front of the LLM (spec § 33): when the
 *    rules are confident, the AI engine can use a smaller model or skip a call.
 *
 * It never claims to be AI and its output is always labelled as a quick read.
 */

export type Confidence = "low" | "medium" | "high";

export interface QuickRead {
  intent: Intent;
  confidence: Confidence;
  category: Pick<ServiceCategory, "id" | "label"> | null;
  detected: {
    timing: string | null;
    budgetInr: number | null;
    location: string | null;
    quantity: number | null;
  };
  missing: RequiredField[];
  /** Request looks like an emergency: show emergency guidance, never queue it. */
  emergency: boolean;
}

const EMERGENCY = /\b(emergency|ambulance|heart attack|unconscious|not breathing|fire|gas leak|accident|bleeding|suicid|overdose|police)\b/i;

// Things SwaDe will not arrange. Kept deliberately narrow; the AI policy layer handles nuance later.
const DISALLOWED = /\b(drugs?|weapons?|guns?|fake (id|document|certificate)|hack(ing)? (into|someone)|escort)\b/i;

const QUOTE = /\b(quot(e|es|ation|ations)|estimates?|compare prices|price comparison|bids?)\b/i;
const ARRANGE = /\b(pick ?up|collect|deliver|drop (it|off)|courier|send (it|this) to)\b/i;
const EVENT = /\b(plan|organi[sz]e)\b.*\b(party|event|birthday|anniversary|get-together|function)\b/i;
const BOOK = /\b(book|find|need|get|looking for|arrange|hire|schedule)\b/i;
const SHOPPING = /\b(buy|purchase|shop for|best .* under)\b/i;
const TRAVEL = /\b(flight|train ticket|bus ticket|hotel|trip|itinerary|visa)\b/i;
const DOCUMENT = /\b(passport|aadhaar|pan card|driving licen[cs]e|certificate|form|affidavit|notar)\b/i;
const RESEARCH = /\b(research|find out|what is the best|compare|which is better)\b/i;

const TIMING =
  /\b(today|tonight|tomorrow|day after tomorrow|this (morning|afternoon|evening|weekend|week)|next (week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|on (monday|tuesday|wednesday|thursday|friday|saturday|sunday)|asap|urgently|right now|\d{1,2}(:\d{2})?\s?(am|pm)|\d{1,2}(st|nd|rd|th)? (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)\b/i;

// ₹5000, rs 5,000, 5k, under 5000 rupees, budget 3000
const BUDGET =
  /(?:₹\s?|\brs\.?\s?|\binr\s?|\bbudget(?: of| is)?\s?(?:₹|rs\.?)?\s?|\bunder\s?(?:₹|rs\.?)?\s?|\bwithin\s?(?:₹|rs\.?)?\s?)(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d+)?)\s?(k|thousand|lakh|l)?\b|\b(\d+(?:\.\d+)?)\s?(k|thousand|lakh)?\s?(?:rupees|rs\b|inr\b)/i;

const NEAR_ME = /\b(near me|nearby|around me|close to me|in my area)\b/i;
const IN_PLACE = /\b(?:in|at|near|around)\s+([A-Z][a-zA-Z]+(?:\s[A-Z][a-zA-Z]+)?)/;
// Phrases that look like "in <Place>" but aren't places.
const NOT_PLACES = new Set(["My", "The", "A", "An", "Our", "Your", "Bangalore Time"]);

const NUMBER_WORDS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6 };
const QUANTITY = /\b(two|three|four|five|six|[2-9])\s+(quot|estimat|option|provider|bid)/i;

function parseBudget(text: string): number | null {
  const m = BUDGET.exec(text);
  if (!m) return null;
  const raw = (m[1] ?? m[3])?.replace(/,/g, "");
  const unit = (m[2] ?? m[4])?.toLowerCase();
  if (!raw) return null;
  let value = Number.parseFloat(raw);
  if (!Number.isFinite(value) || value <= 0) return null;
  if (unit === "k" || unit === "thousand") value *= 1_000;
  if (unit === "lakh" || unit === "l") value *= 100_000;
  return Math.round(value);
}

function parseLocation(text: string): string | null {
  if (NEAR_ME.test(text)) return "near you";
  const m = IN_PLACE.exec(text);
  if (m && m[1] && !NOT_PLACES.has(m[1])) return m[1];
  return null;
}

function parseQuantity(text: string): number | null {
  const m = QUANTITY.exec(text);
  if (!m || !m[1]) return null;
  const w = m[1].toLowerCase();
  return NUMBER_WORDS[w] ?? Number.parseInt(w, 10);
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

/**
 * Keywords match at a word start. Short keywords (≤3 chars, e.g. "ac", "tap")
 * must match a whole word so "ac" doesn't match "accident".
 */
const CATEGORY_MATCHERS = SERVICE_CATEGORIES.flatMap((cat) =>
  cat.keywords.map((kw) => ({
    cat,
    len: kw.length,
    re: new RegExp(`(^|[^a-z0-9])${escapeRegex(kw)}${kw.length <= 3 ? "(?![a-z0-9])" : ""}`, "i"),
  })),
);

function findCategory(text: string): ServiceCategory | null {
  let best: { cat: ServiceCategory; len: number } | null = null;
  for (const m of CATEGORY_MATCHERS) {
    // Prefer the longest (most specific) keyword match.
    if (m.re.test(text) && (!best || m.len > best.len)) best = { cat: m.cat, len: m.len };
  }
  return best?.cat ?? null;
}

export function quickRead(input: string): QuickRead {
  const text = input.trim();

  const detected = {
    timing: TIMING.exec(text)?.[0]?.toLowerCase() ?? null,
    budgetInr: parseBudget(text),
    location: parseLocation(text),
    quantity: parseQuantity(text),
  };

  const emergency = EMERGENCY.test(text);
  const category = findCategory(text);

  let intent: Intent;
  let confidence: Confidence;

  if (DISALLOWED.test(text)) {
    intent = "unsupported";
    confidence = "high";
  } else if (QUOTE.test(text)) {
    intent = "get_quotations";
    confidence = category ? "high" : "medium";
  } else if (EVENT.test(text)) {
    intent = "plan_event";
    confidence = "high";
  } else if (ARRANGE.test(text) && (category?.id === "pickup_delivery" || !category)) {
    intent = "arrange_task";
    confidence = "high";
  } else if (category) {
    intent = category.defaultIntent;
    confidence = BOOK.test(text) ? "high" : "medium";
  } else if (TRAVEL.test(text)) {
    intent = "travel_assistance";
    confidence = "medium";
  } else if (DOCUMENT.test(text)) {
    intent = "document_assistance";
    confidence = "medium";
  } else if (SHOPPING.test(text)) {
    intent = "shopping_assistance";
    confidence = "medium";
  } else if (RESEARCH.test(text)) {
    intent = "general_research";
    confidence = "low";
  } else {
    intent = "general_research";
    confidence = "low";
  }

  const have: Partial<Record<RequiredField, boolean>> = {
    // "near you" tells us the user is local, but SwaDe still needs the actual area/city.
    location: detected.location !== null && detected.location !== "near you",
    timing: detected.timing !== null,
    budget: detected.budgetInr !== null,
    // Scope, addresses: can't reliably detect with rules; the assistant asks.
  };
  const missing = INTENT_REQUIREMENTS[intent].filter((f) => !have[f]);

  return {
    intent,
    confidence,
    category: category ? { id: category.id, label: category.label } : null,
    detected,
    missing,
    emergency,
  };
}
