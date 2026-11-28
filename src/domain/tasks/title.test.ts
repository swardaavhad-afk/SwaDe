import { describe, expect, it } from "vitest";
import { quickRead } from "@/domain/intents/quick-classifier";
import { deriveTaskTitle } from "./title";

const t = (s: string) => deriveTaskTitle(s, quickRead(s));

describe("deriveTaskTitle", () => {
  it("uses the service and timing when confident", () => {
    expect(t("Find a reliable AC repair service near me for tomorrow.")).toBe("AC servicing and repair · tomorrow");
  });
  it("marks quotation tasks", () => {
    expect(t("Get me three quotations for painting my two-bedroom flat.")).toBe("Quotes: Painting");
  });
  it("falls back to the user's words, truncated at a word boundary", () => {
    const title = t(
      "something about organising my grandmother's old photographs into albums and making digital copies for the family",
    );
    expect(title.length).toBeLessThanOrEqual(80);
    expect(title.endsWith("…")).toBe(true);
    expect(title.startsWith("something about organising")).toBe(true);
  });
  it("keeps short requests as-is", () => {
    expect(t("help with my weekend")).toBe("help with my weekend");
  });
});
