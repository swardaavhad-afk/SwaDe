import { describe, expect, it } from "vitest";
import {
  MAX_PROVIDERS_PER_TASK,
  askMoreStatus,
  collectionSummary,
  latestDue,
  compareQuotes,
  quoteInputSchema,
  requestStatusLabel,
  rupeesToMinor,
  shortlistSchema,
  staffQuoteSchema,
  validUntilFrom,
  type QuoteRecord,
} from "./quotes";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

describe("shortlist", () => {
  it("accepts 1–5 unique providers; budget is not shared unless chosen", () => {
    const r = shortlistSchema.parse({ providerIds: [id(1), id(1), id(2)] });
    expect(r).toEqual({ providerIds: [id(1), id(2)], includeBudget: false });
    expect(shortlistSchema.parse({ providerIds: [id(1)], includeBudget: "yes" }).includeBudget).toBe(true);
  });
  it("rejects empty, too many, or malformed ids", () => {
    expect(shortlistSchema.safeParse({ providerIds: [] }).success).toBe(false);
    expect(shortlistSchema.safeParse({ providerIds: [1, 2, 3, 4, 5, 6].map(id) }).success).toBe(false);
    expect(shortlistSchema.safeParse({ providerIds: ["x"] }).success).toBe(false);
  });
});

describe("quote input", () => {
  const base = { priceType: "fixed", amount: "1,500", scope: "Replace tap washer and fix leak" };
  it("parses rupees to paise", () => {
    expect(rupeesToMinor("1,500")).toBe(150000);
    expect(rupeesToMinor("₹ 99.5")).toBe(9950);
    expect(rupeesToMinor("")).toBeNull();
    expect(rupeesToMinor("abc")).toBe("invalid");
    expect(quoteInputSchema.parse(base)).toMatchObject({ amount: 150000, visitCharge: null, validDays: null });
  });
  it("needs a price unless it's priced after inspection", () => {
    expect(quoteInputSchema.safeParse({ ...base, amount: "" }).success).toBe(false);
    expect(quoteInputSchema.safeParse({ ...base, priceType: "inspection_first", amount: "", visitCharge: "200" }).success).toBe(true);
  });
  it("validates ranges and validity days", () => {
    expect(quoteInputSchema.safeParse({ ...base, amount: "0" }).success).toBe(false);
    expect(quoteInputSchema.safeParse({ ...base, validDays: "120" }).success).toBe(false);
    expect(quoteInputSchema.safeParse({ ...base, scope: "x" }).success).toBe(false);
  });
  it("staff-recorded quotes must say how they were obtained", () => {
    expect(staffQuoteSchema.safeParse({ ...base, sourceNote: "" }).success).toBe(false);
    expect(staffQuoteSchema.safeParse({ ...base, sourceNote: "Phone call, 29 Nov" }).success).toBe(true);
  });
  it("valid-until uses India dates", () => {
    expect(validUntilFrom(7, new Date("2026-11-28T20:00:00Z"))).toBe("2026-12-06");
    expect(validUntilFrom(null)).toBeNull();
  });
});

describe("request status wording", () => {
  const now = new Date("2026-11-29T10:00:00Z");
  const future = "2026-11-30T10:00:00Z";
  it("is honest about who is doing what", () => {
    expect(requestStatusLabel({ status: "queued", channel: "assisted", sentAt: null, expiresAt: future }, now).text).toContain(
      "SwaDe team member",
    );
    expect(
      requestStatusLabel({ status: "sent", channel: "provider_inbox", sentAt: now.toISOString(), expiresAt: future }, now).text,
    ).toContain("inbox");
    expect(requestStatusLabel({ status: "sent", channel: "assisted", sentAt: now.toISOString(), expiresAt: future }, now).text).toContain(
      "Contacted by the SwaDe team",
    );
  });
  it("shows no response after the deadline instead of waiting forever", () => {
    expect(
      requestStatusLabel({ status: "sent", channel: "provider_inbox", sentAt: null, expiresAt: "2026-11-29T09:00:00Z" }, now).text,
    ).toBe("No response");
  });
  it("summarises collection", () => {
    const open = { status: "sent" as const, channel: "assisted" as const, sentAt: null, expiresAt: future };
    expect(collectionSummary([open], 1, now)).toBe("1 quote so far. Waiting on 1 provider.");
    expect(collectionSummary([{ ...open, status: "declined" }], 0, now)).toContain("No quotes came in");
  });
});

describe("quote comparison", () => {
  const q = (over: Partial<QuoteRecord>): QuoteRecord => ({
    id: "q",
    providerName: "P",
    priceType: "fixed",
    amountMinor: 100000,
    visitChargeMinor: null,
    scope: "Work",
    materials: null,
    timing: null,
    exclusions: null,
    warranty: null,
    validUntil: null,
    notes: null,
    source: "provider",
    createdAt: "2026-11-29T00:00:00Z",
    ...over,
  });
  it("sorts by price with after-inspection quotes last, and shows unknowns", () => {
    const rows = compareQuotes(
      [
        q({ id: "a", amountMinor: 250000 }),
        q({ id: "b", priceType: "inspection_first", amountMinor: null, visitChargeMinor: 20000 }),
        q({ id: "c", amountMinor: 120000 }),
      ],
      "2026-11-29",
    );
    expect(rows.map((r) => r.id)).toEqual(["c", "a", "b"]);
    expect(rows[2].price).toBe("After inspection · visit ₹200");
    expect(rows[0]).toMatchObject({ price: "₹1,200", warranty: "Not stated", source: "Quoted by the provider in SwaDe" });
  });
  it("labels staff-recorded and expired quotes", () => {
    const [row] = compareQuotes([q({ source: "staff", validUntil: "2026-11-20" })], "2026-11-29");
    expect(row.source).toContain("Recorded by the SwaDe team");
    expect(row).toMatchObject({ expired: true, validity: "Expired 2026-11-20" });
  });
});

describe("asking more providers", () => {
  const now = new Date("2026-11-29T10:00:00Z");
  const past = "2026-11-29T09:00:00Z";
  const open = { status: "sent" as const, expiresAt: "2026-11-30T10:00:00Z" };
  const declined = { status: "declined" as const, expiresAt: past };
  const quoted = { status: "quoted" as const, expiresAt: past };
  const timedOut = { status: "sent" as const, expiresAt: past };
  const notReached = { status: "queued" as const, expiresAt: past };

  it("isn't offered before anything was sent", () => {
    expect(askMoreStatus([], now)).toMatchObject({ ok: false, reason: "none_sent" });
  });
  it("waits until every provider has answered or timed out (no overlapping waves)", () => {
    expect(askMoreStatus([open, declined], now)).toMatchObject({ ok: false, reason: "still_open" });
    expect(askMoreStatus([{ status: "queued", expiresAt: open.expiresAt }], now)).toMatchObject({ ok: false, reason: "still_open" });
  });
  it("is offered after declines, quotes, timeouts and unreached providers", () => {
    expect(askMoreStatus([declined, quoted, timedOut, notReached], now)).toEqual({ ok: true, remaining: MAX_PROVIDERS_PER_TASK - 4 });
  });
  it("stops at the per-task cap", () => {
    const full = Array.from({ length: MAX_PROVIDERS_PER_TASK }, () => declined);
    expect(askMoreStatus(full, now)).toMatchObject({ ok: false, reason: "limit_reached" });
    expect(askMoreStatus(full.slice(1), now)).toEqual({ ok: true, remaining: 1 });
  });
  it("the summary only mentions asking more when it's actually possible", () => {
    const v = (r: { status: "sent" | "declined" | "quoted"; expiresAt: string }) => ({ ...r, channel: "assisted" as const, sentAt: null });
    expect(collectionSummary([v(declined)], 0, now)).toBe("No quotes came in. Nothing was booked. You can ask more providers.");
    expect(collectionSummary([v(quoted)], 1, now)).toBe("All replies are in: 1 quote. You can ask more providers.");
    const full = Array.from({ length: MAX_PROVIDERS_PER_TASK }, () => v(declined));
    expect(collectionSummary(full, 0, now)).toBe("No quotes came in. Nothing was booked.");
  });
  it("reports the latest deadline among open requests across rounds", () => {
    const later = { status: "sent" as const, expiresAt: "2026-12-01T10:00:00Z" };
    expect(latestDue([open, later, declined], now)).toBe(later.expiresAt);
    expect(latestDue([declined, timedOut], now)).toBeNull();
  });
});
