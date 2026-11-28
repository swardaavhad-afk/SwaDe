import { describe, expect, it } from "vitest";
import { quickRead } from "@/domain/intents/quick-classifier";
import { buildIntroMessage } from "./intro-message";

describe("buildIntroMessage", () => {
  it("summarises intent, details and what is missing, without overclaiming", () => {
    const msg = buildIntroMessage(quickRead("Get me three quotations for painting my flat under ₹40,000"));
    expect(msg).toContain("Get quotations (Painting)");
    expect(msg).toContain("budget: up to ₹40,000");
    expect(msg).toContain("3 options wanted");
    expect(msg).toContain("where the service is needed");
    expect(msg).toContain("Nothing has been sent to any provider.");
    expect(msg).not.toMatch(/booked|confirmed|contacted the|searching/i);
  });

  it("explains unsupported requests", () => {
    expect(buildIntroMessage(quickRead("get me a fake certificate"))).toContain("isn't something SwaDe can help with");
  });

  it("omits the missing section when nothing is missing", () => {
    const msg = buildIntroMessage(quickRead("Find a reliable AC repair service near me for tomorrow"));
    expect(msg).not.toContain("will need");
  });
});
