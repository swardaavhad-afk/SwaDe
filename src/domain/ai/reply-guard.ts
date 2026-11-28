/**
 * Honesty guard for model-written replies (spec § 4.3).
 *
 * During Phases 4–5 SwaDe cannot book, pay, contact providers or verify
 * anything. Any reply that claims otherwise is replaced with a safe message.
 * Deterministic and conservative: false positives only cost a blander reply.
 */

const FORBIDDEN_CLAIMS: RegExp[] = [
  /\b(i|we)(['’]ve| have| had)? (booked|reserved|scheduled|confirmed|arranged|paid|ordered|purchased|sent|contacted|called|messaged|emailed|hired|assigned)\b/i,
  /\b(i|we)['’]ll (now )?(book|pay|call|contact|message|email|send)\b(?! (?:you|a summary))/i,
  /\b(booking|appointment|reservation|order|payment) (is|has been|was) (confirmed|booked|made|placed|processed|completed|done)\b/i,
  /\b(provider|technician|plumber|electrician|painter|tutor|driver|vendor)s? (has|have) (accepted|confirmed|agreed)\b/i,
  /\b(is|are) (verified|certified|available) (for|on|at|tomorrow|today)\b/i,
  /\b(verified|top[- ]rated|best[- ]rated) (provider|technician|professional)s?\b/i,
  /\b(your task is|task has been|it(['’]s| is)) (complete|completed|done|finished)\b/i,
  /\b(on (his|her|their|the) way|will (arrive|reach) (at|by|in))\b/i,
];

/** Rupee amounts in a reply may only echo amounts the user already gave. */
const RUPEES = /(?:₹|rs\.?\s?|inr\s?)(\d[\d,]*)/gi;

export interface GuardResult {
  ok: boolean;
  reasons: string[];
}

export function checkReply(reply: string, userTexts: string[]): GuardResult {
  const reasons: string[] = [];
  for (const re of FORBIDDEN_CLAIMS) {
    if (re.test(reply)) reasons.push(`claim:${re.source.slice(0, 40)}`);
  }
  const userAmounts = new Set(
    userTexts.flatMap((t) => [...t.matchAll(RUPEES)].map((m) => m[1]!.replace(/,/g, ""))),
  );
  for (const m of reply.matchAll(RUPEES)) {
    const amount = m[1]!.replace(/,/g, "");
    if (!userAmounts.has(amount)) reasons.push(`price:${amount}`);
  }
  if (/https?:\/\/|www\./i.test(reply)) reasons.push("link");
  if (/\+?\d[\d\s-]{9,}\d/.test(reply)) reasons.push("phone_number");
  return { ok: reasons.length === 0, reasons };
}

export const SAFE_FALLBACK_REPLY =
  "Thanks, I've noted that on your task. SwaDe can't contact providers or book anything yet during early access, so nothing has been sent or arranged.";

/** Clamp to a sane length and strip control characters. */
export function sanitizeReply(reply: string, max = 900): string {
  const clean = reply.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}
