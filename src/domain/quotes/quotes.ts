import { z } from "zod";

/**
 * Phase 8: quotation requests and quotes. Pure logic (validation, honest
 * status wording, normalised comparison). Persistence lives in src/server/quotes.
 */

export const MAX_SHORTLIST = 5;
/**
 * Most providers one task may ever be sent to, across all rounds. Keeps dispatch
 * controlled (no provider spam) and is enforced again by the database.
 * Keep in sync with quote_requests_cap() in 20261129150000_quote_rounds.sql.
 */
export const MAX_PROVIDERS_PER_TASK = 15;
/** Providers have this long to answer before a request shows as "no response". */
export const REQUEST_TTL_HOURS = 48;

export type RequestStatus = "queued" | "sent" | "quoted" | "declined" | "cancelled";
export type Channel = "provider_inbox" | "assisted";
export type PriceType = "fixed" | "estimate" | "inspection_first";

export const PRICE_TYPE_LABELS: Record<PriceType, string> = {
  fixed: "Fixed price",
  estimate: "Estimate (final price may change)",
  inspection_first: "Price after inspection",
};

const clean = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep this under ${max} characters.`)
    .transform((s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/[ \t]+/g, " "));

const optional = (max: number) =>
  clean(max)
    .optional()
    .transform((v) => (v ? v : null));

/** Rupees as typed ("1,500", "1500.50") → paise. Empty → null. */
export function rupeesToMinor(v: string | undefined | null): number | null | "invalid" {
  if (v === undefined || v === null || !v.trim()) return null;
  const s = v.replace(/[,\s₹]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return "invalid";
  return Math.round(Number(s) * 100);
}

const rupees = (opts: { min: number; max: number; label: string }) =>
  z
    .string()
    .optional()
    .transform((v, ctx) => {
      const m = rupeesToMinor(v);
      if (m === "invalid" || (m !== null && (m < opts.min * 100 || m > opts.max * 100))) {
        ctx.addIssue({
          code: "custom",
          message: `Enter ${opts.label} in rupees (₹${opts.min.toLocaleString("en-IN")}–₹${opts.max.toLocaleString("en-IN")}).`,
        });
        return z.NEVER;
      }
      return m;
    });

export const shortlistSchema = z.object({
  providerIds: z
    .array(z.uuid())
    .min(1, "Pick at least one provider.")
    .max(MAX_SHORTLIST, `Pick up to ${MAX_SHORTLIST} providers.`)
    .transform((ids) => [...new Set(ids)]),
  includeBudget: z
    .string()
    .optional()
    .transform((v) => v === "yes"),
});

export const quoteInputSchema = z
  .object({
    priceType: z.enum(["fixed", "estimate", "inspection_first"], { message: "Choose how the price works." }),
    amount: rupees({ min: 1, max: 10_000_000, label: "the price" }),
    visitCharge: rupees({ min: 0, max: 100_000, label: "the visit charge" }),
    scope: clean(1000).pipe(z.string().min(3, "Describe what the price covers.")),
    materials: optional(500),
    timing: optional(200),
    exclusions: optional(500),
    warranty: optional(200),
    validDays: z
      .string()
      .optional()
      .transform((v, ctx) => {
        if (!v || !v.trim()) return null;
        const n = Number(v);
        if (!Number.isInteger(n) || n < 1 || n > 90) {
          ctx.addIssue({ code: "custom", message: "Enter 1 to 90 days." });
          return z.NEVER;
        }
        return n;
      }),
    notes: optional(500),
  })
  .superRefine((q, ctx) => {
    if (q.priceType !== "inspection_first" && q.amount === null) {
      ctx.addIssue({ code: "custom", path: ["amount"], message: "Enter the price, or choose “Price after inspection”." });
    }
  });

export const staffQuoteSchema = quoteInputSchema.and(
  z.object({ sourceNote: clean(500).pipe(z.string().min(5, "Say how you got this quote (e.g. phone call, date).")) }),
);

export const declineSchema = z.object({ reason: optional(300) });

export type QuoteInput = z.output<typeof quoteInputSchema>;

/** Valid-until date (YYYY-MM-DD, India time) from a number of days. */
export function validUntilFrom(days: number | null, now: Date = new Date()): string | null {
  if (days === null) return null;
  const ist = new Date(now.getTime() + 5.5 * 3600_000 + days * 86_400_000);
  return ist.toISOString().slice(0, 10);
}

export function formatInr(minor: number): string {
  return `₹${(minor / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

// ------------------------------------------------------------ status wording

export interface RequestView {
  status: RequestStatus;
  channel: Channel;
  sentAt: string | null;
  expiresAt: string;
}

/** A sent request past its deadline with no answer is shown as "no response" (computed, never stored early). */
export function isExpired(r: Pick<RequestView, "status" | "expiresAt">, now: Date = new Date()): boolean {
  return (r.status === "queued" || r.status === "sent") && new Date(r.expiresAt) <= now;
}

/** Honest per-provider status for the customer. */
export function requestStatusLabel(r: RequestView, now: Date = new Date()): { text: string; tone: "accent" | "amber" | "neutral" } {
  if (r.status === "quoted") return { text: "Quote received", tone: "accent" };
  if (r.status === "declined") return { text: "Declined", tone: "neutral" };
  if (r.status === "cancelled") return { text: "Cancelled", tone: "neutral" };
  if (isExpired(r, now)) return { text: r.status === "queued" ? "Not reached in time" : "No response", tone: "neutral" };
  if (r.status === "queued") return { text: "Waiting for a SwaDe team member to contact them", tone: "amber" };
  return r.channel === "provider_inbox"
    ? { text: "Sent to their SwaDe inbox, waiting for a reply", tone: "amber" }
    : { text: "Contacted by the SwaDe team, waiting for a reply", tone: "amber" };
}

export function isOpen(r: Pick<RequestView, "status" | "expiresAt">, now: Date = new Date()): boolean {
  return (r.status === "queued" || r.status === "sent") && !isExpired(r, now);
}

// ------------------------------------------------------------ comparison

export interface QuoteRecord {
  id: string;
  providerName: string;
  priceType: PriceType;
  amountMinor: number | null;
  visitChargeMinor: number | null;
  scope: string;
  materials: string | null;
  timing: string | null;
  exclusions: string | null;
  warranty: string | null;
  validUntil: string | null;
  notes: string | null;
  source: "provider" | "staff";
  createdAt: string;
}

export interface QuoteRow {
  id: string;
  provider: string;
  price: string;
  priceType: string;
  included: string;
  materials: string;
  timing: string;
  exclusions: string;
  warranty: string;
  validity: string;
  notes: string | null;
  source: string;
  expired: boolean;
}

const NOT_STATED = "Not stated";

/** Same fields for every quote, unknowns shown as unknown. Sorted by price (priced quotes first); no "best" label. */
export function compareQuotes(
  quotes: QuoteRecord[],
  today: string = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10),
): QuoteRow[] {
  const sorted = [...quotes].sort((a, b) => {
    const pa = a.amountMinor ?? Number.MAX_SAFE_INTEGER;
    const pb = b.amountMinor ?? Number.MAX_SAFE_INTEGER;
    return pa - pb || a.createdAt.localeCompare(b.createdAt);
  });
  return sorted.map((q) => {
    let price: string;
    if (q.amountMinor !== null) price = formatInr(q.amountMinor);
    else price = "After inspection";
    if (q.visitChargeMinor !== null) price += q.visitChargeMinor === 0 ? " · free visit" : ` · visit ${formatInr(q.visitChargeMinor)}`;
    const expired = q.validUntil !== null && q.validUntil < today;
    return {
      id: q.id,
      provider: q.providerName,
      price,
      priceType: PRICE_TYPE_LABELS[q.priceType],
      included: q.scope,
      materials: q.materials ?? NOT_STATED,
      timing: q.timing ?? NOT_STATED,
      exclusions: q.exclusions ?? NOT_STATED,
      warranty: q.warranty ?? NOT_STATED,
      validity: q.validUntil ? `${expired ? "Expired" : "Valid until"} ${q.validUntil}` : NOT_STATED,
      notes: q.notes,
      source: q.source === "provider" ? "Quoted by the provider in SwaDe" : "Recorded by the SwaDe team from the provider (e.g. by phone)",
      expired,
    };
  });
}

/** Summary line for the customer when every request has been answered or timed out. */
export function collectionSummary(requests: RequestView[], quotes: number, now: Date = new Date()): string {
  const open = requests.filter((r) => isOpen(r, now)).length;
  if (open > 0) return `${quotes} quote${quotes === 1 ? "" : "s"} so far. Waiting on ${open} provider${open === 1 ? "" : "s"}.`;
  const more = askMoreStatus(requests, now).ok ? " You can ask more providers." : "";
  if (quotes === 0) return `No quotes came in. Nothing was booked.${more}`;
  return `All replies are in: ${quotes} quote${quotes === 1 ? "" : "s"}.${more}`;
}

/** Latest reply deadline among requests still open (null when none are open). */
export function latestDue(requests: Pick<RequestView, "status" | "expiresAt">[], now: Date = new Date()): string | null {
  const open = requests.filter((r) => isOpen(r, now)).map((r) => r.expiresAt);
  return open.length ? open.reduce((a, b) => (new Date(b) > new Date(a) ? b : a)) : null;
}

export type AskMoreStatus =
  | { ok: true; remaining: number }
  | { ok: false; reason: "none_sent" | "still_open" | "limit_reached"; message: string };

/**
 * Can the customer start another round of requests? Only once the current
 * round has finished (every request answered, declined or timed out), so
 * providers aren't contacted in overlapping waves, and only up to
 * MAX_PROVIDERS_PER_TASK providers in total.
 */
export function askMoreStatus(requests: Pick<RequestView, "status" | "expiresAt">[], now: Date = new Date()): AskMoreStatus {
  if (requests.length === 0) return { ok: false, reason: "none_sent", message: "No requests have been sent for this task yet." };
  if (requests.some((r) => isOpen(r, now))) {
    return { ok: false, reason: "still_open", message: "Some providers can still reply. You can ask more once they have." };
  }
  const remaining = MAX_PROVIDERS_PER_TASK - requests.length;
  if (remaining <= 0) {
    return {
      ok: false,
      reason: "limit_reached",
      message: `This task has already been sent to ${MAX_PROVIDERS_PER_TASK} providers, the most SwaDe sends for one task.`,
    };
  }
  return { ok: true, remaining };
}
