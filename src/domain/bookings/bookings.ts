import { z } from "zod";
import { normalizeIndianMobile } from "@/domain/auth/schemas";
import { formatInr, rupeesToMinor, type PriceType } from "@/domain/quotes/quotes";

const PRICE_KIND: Record<PriceType, string> = {
  fixed: "fixed price",
  estimate: "estimate, final price may change",
  inspection_first: "price set after inspection",
};

/**
 * Phase 9: booking. Pure rules (validation, honest wording, time handling).
 * Persistence lives in src/server/bookings; the database enforces the same
 * rules again (20261129170000_bookings.sql).
 *
 * Founder decisions (2026-11-29):
 * - contact details reach the provider only after they confirm;
 * - the customer pays the provider directly; SwaDe takes no payment;
 * - cancelling is free at any time, with explicit confirmation; the provider is told.
 */

/** A provider has this long to confirm or decline a booking request. */
export const BOOKING_TTL_HOURS = 24;
/** Visits can be scheduled up to this far ahead. */
export const MAX_SCHEDULE_DAYS = 60;

export type BookingStatus = "requested" | "confirmed" | "declined" | "cancelled" | "in_progress" | "completed";
export const ACTIVE_BOOKING_STATUSES: readonly BookingStatus[] = ["requested", "confirmed", "in_progress"];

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

// ------------------------------------------------------------ India time

const IST_OFFSET_MS = 5.5 * 3600_000;

/** "2026-11-30T10:30" typed in India time (datetime-local) → ISO instant. null if malformed. */
export function istLocalToIso(v: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number) as [number, number, number, number, number, number];
  const utc = Date.UTC(y, mo - 1, d, h, mi) - IST_OFFSET_MS;
  const check = new Date(utc + IST_OFFSET_MS);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null; // e.g. 31 Feb
  return new Date(utc).toISOString();
}

/** A visit time: in the future (by at least 15 minutes) and within MAX_SCHEDULE_DAYS. */
const visitTime = (now: () => Date) =>
  z.string().transform((v, ctx) => {
    const iso = istLocalToIso(v);
    if (!iso) {
      ctx.addIssue({ code: "custom", message: "Choose a date and time." });
      return z.NEVER;
    }
    const t = new Date(iso).getTime();
    const n = now().getTime();
    if (t < n + 15 * 60_000) {
      ctx.addIssue({ code: "custom", message: "Choose a time in the future." });
      return z.NEVER;
    }
    if (t > n + MAX_SCHEDULE_DAYS * 86_400_000) {
      ctx.addIssue({ code: "custom", message: `Choose a time within the next ${MAX_SCHEDULE_DAYS} days.` });
      return z.NEVER;
    }
    return iso;
  });

// ------------------------------------------------------------ schemas

/** Customer chooses a quote. Phone and address are shared with the provider only after they confirm. */
export const chooseQuoteSchema = z.object({
  quotationId: z.uuid({ message: "Choose a quote." }),
  phone: z.string().transform((v, ctx) => {
    const n = normalizeIndianMobile(v);
    if (!n) {
      ctx.addIssue({ code: "custom", message: "Enter a 10-digit Indian mobile number." });
      return z.NEVER;
    }
    return n;
  }),
  address: clean(300).pipe(z.string().min(5, "Enter the address where the work is needed.")),
  preferredTime: optional(200),
});
export type ChooseQuoteInput = z.output<typeof chooseQuoteSchema>;

export const confirmBookingSchema = (now: () => Date = () => new Date()) =>
  z.object({ scheduledFor: visitTime(now), note: optional(300) });

export const proposeTimeSchema = (now: () => Date = () => new Date()) =>
  z.object({ proposedFor: visitTime(now), note: optional(300) });

export const bookingDeclineSchema = z.object({ reason: optional(300) });
export const cancelBookingSchema = z.object({ reason: optional(300) });

export const markDoneSchema = z.object({
  finalAmount: z
    .string()
    .optional()
    .transform((v, ctx) => {
      const m = rupeesToMinor(v);
      if (m === "invalid" || (m !== null && (m < 0 || m > 10_000_000 * 100))) {
        ctx.addIssue({ code: "custom", message: "Enter the final price in rupees, or leave it empty." });
        return z.NEVER;
      }
      return m;
    }),
});

// ------------------------------------------------------------ wording

export function isRequestExpired(b: { status: BookingStatus; expiresAt: string }, now: Date = new Date()): boolean {
  return b.status === "requested" && new Date(b.expiresAt) <= now;
}

export function isActive(b: { status: BookingStatus; expiresAt: string }, now: Date = new Date()): boolean {
  return ACTIVE_BOOKING_STATUSES.includes(b.status) && !isRequestExpired(b, now);
}

/** Honest booking status for the customer. */
export function customerBookingLabel(
  b: { status: BookingStatus; channel: "provider_inbox" | "assisted"; expiresAt: string; cancelledBy: string | null },
  now: Date = new Date(),
): { text: string; tone: "accent" | "amber" | "neutral" } {
  switch (b.status) {
    case "requested":
      if (isRequestExpired(b, now)) return { text: "No reply in time. Nothing is booked", tone: "neutral" };
      return b.channel === "provider_inbox"
        ? { text: "Waiting for the provider to confirm", tone: "amber" }
        : { text: "A SwaDe team member is asking the provider to confirm", tone: "amber" };
    case "confirmed":
      return { text: "Confirmed by the provider", tone: "accent" };
    case "in_progress":
      return { text: "Work started", tone: "accent" };
    case "completed":
      return { text: "Completed", tone: "accent" };
    case "declined":
      return { text: "The provider declined. Nothing is booked", tone: "neutral" };
    case "cancelled":
      return {
        text: b.cancelledBy === "provider" ? "Cancelled by the provider" : b.cancelledBy === "system" ? "Request closed" : "Cancelled by you",
        tone: "neutral",
      };
  }
}

/** One line describing the price the customer approved (never presented as final). */
export function priceLine(p: { priceType: PriceType; amountMinor: number | null; visitChargeMinor: number | null }): string {
  const amount = p.amountMinor !== null ? formatInr(p.amountMinor) : "Price after inspection";
  const visit =
    p.visitChargeMinor === null ? "" : p.visitChargeMinor === 0 ? " · free visit" : ` · visit charge ${formatInr(p.visitChargeMinor)}`;
  return `${amount}${visit} (${PRICE_KIND[p.priceType]})`;
}

/** "Sat, 30 Nov, 10:30 am" in India time. */
export function formatIst(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** The approval's immutable scope for a booking (also what the database checks the booking against). */
export interface BookingScope {
  quotation_id: string;
  provider: { id: string; name: string };
  price: { type: PriceType; amount_minor: number | null; visit_charge_minor: number | null };
  scope: string;
  preferred_time: string | null;
  payment: "direct_to_provider";
  share: { name: string; phone: string; address: string };
  share_when: "after_provider_confirms";
}

export function bookingSummary(s: BookingScope): string {
  return `Book ${s.provider.name} for ${priceLine({
    priceType: s.price.type,
    amountMinor: s.price.amount_minor,
    visitChargeMinor: s.price.visit_charge_minor,
  })}. You pay the provider directly; SwaDe doesn't take payment. Your name, phone and address go to ${s.provider.name} only after they confirm.`;
}
