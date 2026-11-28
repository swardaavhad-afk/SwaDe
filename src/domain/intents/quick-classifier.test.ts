import { describe, expect, it } from "vitest";
import { quickRead } from "./quick-classifier";
import { requestTextSchema } from "../requests/request-schema";

describe("quickRead — spec use cases", () => {
  it("A: find and book AC repair", () => {
    const r = quickRead("Find a reliable AC repair service near me for tomorrow.");
    expect(r.intent).toBe("find_and_book");
    expect(r.category?.id).toBe("ac_repair");
    expect(r.confidence).toBe("high");
    expect(r.detected.timing).toBe("tomorrow");
    expect(r.detected.location).toBe("near you");
    // "Near me" isn't an address: the area/city is still needed.
    expect(r.missing).toEqual(["location"]);
  });

  it("B: three painting quotations", () => {
    const r = quickRead("Get me three quotations for painting my two-bedroom flat.");
    expect(r.intent).toBe("get_quotations");
    expect(r.category?.id).toBe("painting");
    expect(r.detected.quantity).toBe(3);
    expect(r.missing).toContain("location");
    expect(r.missing).toContain("scope");
  });

  it("C: arrange laptop pickup and delivery", () => {
    const r = quickRead("Collect my repaired laptop from the service centre and deliver it to my office.");
    expect(r.intent).toBe("arrange_task");
    expect(r.missing).toEqual(["pickup_address", "drop_address", "timing"]);
  });
});

describe("quickRead — details", () => {
  it("parses budgets in common Indian formats", () => {
    expect(quickRead("deep cleaning under ₹3,000").detected.budgetInr).toBe(3000);
    expect(quickRead("painter budget rs 25k").detected.budgetInr).toBe(25000);
    expect(quickRead("movers within 1.5 lakh").detected.budgetInr).toBe(150000);
    expect(quickRead("tutor for 4000 rupees a month").detected.budgetInr).toBe(4000);
    expect(quickRead("find a plumber").detected.budgetInr).toBeNull();
  });

  it("detects named places but not pronoun phrases", () => {
    expect(quickRead("Find a plumber in Pune tomorrow").detected.location).toBe("Pune");
    expect(quickRead("Fix the leak in My kitchen").detected.location).toBeNull();
  });

  it("does not confuse 'ac' with words that start with it", () => {
    expect(quickRead("I had an accident with my bike, need a mechanic").category?.id).toBe("car_service");
    expect(quickRead("need an accountant").category).toBeNull();
  });

  it("flags emergencies", () => {
    expect(quickRead("There is a gas leak in my kitchen").emergency).toBe(true);
    expect(quickRead("Find an electrician").emergency).toBe(false);
  });

  it("marks disallowed requests unsupported", () => {
    expect(quickRead("get me a fake certificate").intent).toBe("unsupported");
  });

  it("falls back to low-confidence research", () => {
    const r = quickRead("something about my weekend");
    expect(r.confidence).toBe("low");
  });

  it("plans events", () => {
    const r = quickRead("Plan a small birthday party for 20 people on Saturday");
    expect(r.intent).toBe("plan_event");
  });
});

describe("requestTextSchema", () => {
  it("trims and strips control characters", () => {
    expect(requestTextSchema.parse("  fix my tap\u0007  ")).toBe("fix my tap");
  });
  it("rejects too-short and too-long input", () => {
    expect(requestTextSchema.safeParse("hi").success).toBe(false);
    expect(requestTextSchema.safeParse("x".repeat(1001)).success).toBe(false);
  });
});
