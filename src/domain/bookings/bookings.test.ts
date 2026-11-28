import { describe, expect, it } from "vitest";
import { checkTransition } from "@/domain/tasks/state-machine";
import {
  bookingSummary,
  chooseQuoteSchema,
  confirmBookingSchema,
  customerBookingLabel,
  formatIst,
  isActive,
  isRequestExpired,
  istLocalToIso,
  markDoneSchema,
  priceLine,
  type BookingScope,
} from "./bookings";

const now = new Date("2026-11-29T04:30:00Z"); // 10:00 India time
const fixedNow = () => now;
const qid = "00000000-0000-4000-8000-000000000001";

describe("India time input", () => {
  it("reads datetime-local values as India time", () => {
    expect(istLocalToIso("2026-11-30T10:30")).toBe("2026-11-30T05:00:00.000Z");
    expect(formatIst("2026-11-30T05:00:00.000Z")).toMatch(/30 Nov/);
  });
  it("rejects malformed and impossible dates", () => {
    expect(istLocalToIso("30/11/2026 10:30")).toBeNull();
    expect(istLocalToIso("2026-02-31T10:00")).toBeNull();
    expect(istLocalToIso("")).toBeNull();
  });
});

describe("confirming a visit time", () => {
  const schema = confirmBookingSchema(fixedNow);
  it("accepts a future time within 60 days", () => {
    expect(schema.parse({ scheduledFor: "2026-11-30T11:00", note: "" })).toEqual({ scheduledFor: "2026-11-30T05:30:00.000Z", note: null });
  });
  it("refuses past, too-soon and far-future times", () => {
    expect(schema.safeParse({ scheduledFor: "2026-11-29T09:00" }).success).toBe(false); // past
    expect(schema.safeParse({ scheduledFor: "2026-11-29T10:05" }).success).toBe(false); // < 15 min
    expect(schema.safeParse({ scheduledFor: "2027-03-01T10:00" }).success).toBe(false); // > 60 days
    expect(schema.safeParse({ scheduledFor: "tomorrow" }).success).toBe(false);
  });
});

describe("choosing a quote", () => {
  it("normalises the phone number and needs an address", () => {
    const r = chooseQuoteSchema.parse({ quotationId: qid, phone: "98765 43210", address: "  12, Shanti Nagar, Amrutdham ", preferredTime: "" });
    expect(r).toEqual({ quotationId: qid, phone: "+919876543210", address: "12, Shanti Nagar, Amrutdham", preferredTime: null });
    expect(chooseQuoteSchema.safeParse({ quotationId: qid, phone: "12345", address: "12 Lane" }).success).toBe(false);
    expect(chooseQuoteSchema.safeParse({ quotationId: qid, phone: "9876543210", address: "x" }).success).toBe(false);
    expect(chooseQuoteSchema.safeParse({ quotationId: "nope", phone: "9876543210", address: "12 Lane" }).success).toBe(false);
  });
});

describe("final price", () => {
  it("is optional and validated", () => {
    expect(markDoneSchema.parse({ finalAmount: "" })).toEqual({ finalAmount: null });
    expect(markDoneSchema.parse({ finalAmount: "1,350" })).toEqual({ finalAmount: 135000 });
    expect(markDoneSchema.safeParse({ finalAmount: "abc" }).success).toBe(false);
  });
});

describe("honest booking status", () => {
  const base = { channel: "provider_inbox" as const, cancelledBy: null, expiresAt: "2026-11-30T04:30:00Z" };
  it("never claims a booking before the provider confirms", () => {
    expect(customerBookingLabel({ ...base, status: "requested" }, now).text).toBe("Waiting for the provider to confirm");
    expect(customerBookingLabel({ ...base, status: "requested", channel: "assisted" }, now).text).toContain("SwaDe team member");
    expect(customerBookingLabel({ ...base, status: "confirmed" }, now).text).toBe("Confirmed by the provider");
  });
  it("shows an unanswered request as expired, not waiting forever", () => {
    const late = { ...base, status: "requested" as const, expiresAt: "2026-11-29T04:00:00Z" };
    expect(isRequestExpired(late, now)).toBe(true);
    expect(isActive(late, now)).toBe(false);
    expect(customerBookingLabel(late, now).text).toContain("Nothing is booked");
  });
  it("says who cancelled", () => {
    expect(customerBookingLabel({ ...base, status: "cancelled", cancelledBy: "provider" }, now).text).toBe("Cancelled by the provider");
    expect(customerBookingLabel({ ...base, status: "cancelled", cancelledBy: "customer" }, now).text).toBe("Cancelled by you");
  });
});

describe("price and approval wording", () => {
  it("labels estimates and inspection prices as such", () => {
    expect(priceLine({ priceType: "estimate", amountMinor: 120000, visitChargeMinor: 0 })).toBe("₹1,200 · free visit (estimate (final price may change))");
    expect(priceLine({ priceType: "inspection_first", amountMinor: null, visitChargeMinor: 20000 })).toContain("Price after inspection");
  });
  it("states payment and contact sharing, and fits the approval summary limit", () => {
    const scope: BookingScope = {
      quotation_id: qid,
      provider: { id: qid, name: "A".repeat(120) },
      price: { type: "fixed", amount_minor: 150000, visit_charge_minor: null },
      scope: "Fix the leak",
      preferred_time: null,
      payment: "direct_to_provider",
      share: { name: "N", phone: "+919876543210", address: "12 Lane" },
      share_when: "after_provider_confirms",
    };
    const s = bookingSummary(scope);
    expect(s).toContain("You pay the provider directly");
    expect(s).toContain("only after they confirm");
    expect(s).not.toContain("9876543210"); // contact values aren't in the summary text
    expect(s.length).toBeLessThanOrEqual(500);
  });
});

describe("booking transitions", () => {
  it("a cancelled confirmed booking returns the task to its options", () => {
    expect(checkTransition("CONFIRMED", "OPTIONS_READY", { actor: "user" })).toMatchObject({ ok: true });
    expect(checkTransition("CONFIRMED", "OPTIONS_READY", { actor: "provider" })).toMatchObject({ ok: true });
  });
  it("completion needs the customer's confirmation", () => {
    expect(checkTransition("IN_PROGRESS", "COMPLETED", { actor: "provider" })).toMatchObject({ ok: false, reason: "COMPLETION_UNVERIFIED" });
    expect(checkTransition("IN_PROGRESS", "COMPLETED", { actor: "user", userConfirmedCompletion: true })).toMatchObject({ ok: true });
  });
});
