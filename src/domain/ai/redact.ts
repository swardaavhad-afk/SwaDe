/**
 * Data minimisation before text leaves SwaDe for an AI provider (spec § 29).
 *
 * The assistant needs WHAT the task is, WHERE (area/city) and WHEN — never a
 * way to identify or contact the person. Contact details and government /
 * financial identifiers are replaced with neutral placeholders. Applied to
 * every provider; essential on Gemini's free tier, whose terms say content may
 * be used to improve Google products and reviewed by humans.
 *
 * Six-digit PIN codes are kept: they're a coarse location the task needs.
 */
const RULES: { re: RegExp; replacement: string }[] = [
  // Email addresses
  { re: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, replacement: "[email removed]" },
  // Payment card numbers: 13–19 digits, optionally grouped
  { re: /\b(?:\d[ -]?){12,18}\d\b/g, replacement: "[number removed]" },
  // Aadhaar: 12 digits, often grouped 4-4-4
  { re: /\b\d{4}[ -]?\d{4}[ -]?\d{4}\b/g, replacement: "[ID removed]" },
  // PAN: 5 letters, 4 digits, 1 letter
  { re: /\b[A-Z]{5}\d{4}[A-Z]\b/gi, replacement: "[ID removed]" },
  // Indian mobile numbers with optional +91 / 0 prefix and separators
  { re: /(?:\+?91[\s-]?|\b0)?[6-9]\d{4}[\s-]?\d{5}\b/g, replacement: "[phone removed]" },
  // Landlines like 020-12345678 / 022 2345 6789
  { re: /\b0\d{2,4}[\s-]\d{3,4}[\s-]?\d{4}\b/g, replacement: "[phone removed]" },
  // UPI IDs (name@bank)
  { re: /\b[\w.-]{2,}@(?:ok)?[a-z]{2,}\b/gi, replacement: "[UPI ID removed]" },
];

export function redactForAi(text: string): string {
  let out = text;
  for (const { re, replacement } of RULES) out = out.replace(re, replacement);
  return out;
}
