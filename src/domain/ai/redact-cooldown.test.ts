import { describe, expect, it } from "vitest";
import { buildChatTurns } from "./context";
import { QuotaCooldown } from "./cooldown";
import { redactForAi } from "./redact";

describe("redactForAi", () => {
  it.each([
    ["call me on 98765 43210", "call me on [phone removed]"],
    ["my number is +91-9876543210", "my number is [phone removed]"],
    ["or 09876543210", "or [phone removed]"],
    ["office 020-25671234", "office [phone removed]"],
    ["email asha.rao@example.com please", "email [email removed] please"],
    ["aadhaar 1234 5678 9012", "aadhaar [ID removed]"],
    ["PAN ABCDE1234F", "PAN [ID removed]"],
    ["card 4111 1111 1111 1111", "card [number removed]"],
    ["pay to asha@okaxis", "pay to [UPI ID removed]"],
  ])("%s", (input, expected) => {
    expect(redactForAi(input)).toBe(expected);
  });

  it("keeps what the task needs: area, PIN code, budget, dates, quantities", () => {
    const text = "Paint my 2BHK in Kothrud, Pune 411038 by 15 Dec, budget ₹40,000, 3 quotes, 1100 sq ft";
    expect(redactForAi(text)).toBe(text);
  });

  it("is applied to every message in the AI context", () => {
    const turns = buildChatTurns([{ role: "user", content: "Plumber needed, call 9876543210" }]);
    expect(turns[0]!.content).toBe("Plumber needed, call [phone removed]");
  });
});

describe("QuotaCooldown", () => {
  it("pauses after a quota error, backs off exponentially and resets on success", () => {
    let t = 0;
    const c = new QuotaCooldown(1000, 5000, () => t);
    expect(c.isActive()).toBe(false);
    expect(c.trip()).toBe(1000);
    expect(c.isActive()).toBe(true);
    t = 1000;
    expect(c.isActive()).toBe(false);
    expect(c.trip()).toBe(2000);
    expect(c.trip()).toBe(4000);
    expect(c.trip()).toBe(5000); // capped
    c.reset();
    expect(c.isActive()).toBe(false);
    expect(c.trip()).toBe(1000);
  });
});
