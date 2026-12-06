import { describe, expect, it } from "vitest";
import { normalizeIndianMobile, onboardingSchema, phoneCodeSchema, phoneSignInSchema, safeNextPath, signUpSchema } from "./schemas";

describe("normalizeIndianMobile", () => {
  it.each([
    ["9876543210", "+919876543210"],
    ["98765 43210", "+919876543210"],
    ["+91-98765-43210", "+919876543210"],
    ["919876543210", "+919876543210"],
    ["09876543210", "+919876543210"],
    ["0919876543210", "+919876543210"],
  ])("%s → %s", (input, out) => {
    expect(normalizeIndianMobile(input)).toBe(out);
  });

  it.each(["12345", "5876543210", "98765432101", "abc9876543210", "+1 415 555 0100"])("rejects %s", (input) => {
    expect(normalizeIndianMobile(input)).toBeNull();
  });
});

describe("safeNextPath", () => {
  it("keeps same-site paths", () => {
    expect(safeNextPath("/app")).toBe("/app");
    expect(safeNextPath("/app/tasks?x=1#y")).toBe("/app/tasks?x=1#y");
  });
  it.each(["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "app", "/app\r\nSet-Cookie: x"])(
    "rejects %s",
    (input) => {
      expect(safeNextPath(input)).toBe("/app");
    },
  );
  it("uses fallback for empty", () => {
    expect(safeNextPath(null, "/onboarding")).toBe("/onboarding");
  });
});

describe("signUpSchema", () => {
  it("normalises email and name", () => {
    const r = signUpSchema.parse({ fullName: "  Asha   Rao ", email: " Asha@Example.COM ", password: "longenough" });
    expect(r).toEqual({ fullName: "Asha Rao", email: "asha@example.com", password: "longenough" });
  });
  it("rejects short passwords and bad emails", () => {
    expect(signUpSchema.safeParse({ fullName: "A", email: "nope", password: "short" }).success).toBe(false);
  });
});

describe("onboardingSchema", () => {
  it("drops coordinates without consent", () => {
    const r = onboardingSchema.parse({ fullName: "Asha", latitude: "18.5204", longitude: "73.8567" });
    expect(r.latitude).toBeNull();
    expect(r.locationConsent).toBe(false);
  });
  it("keeps rounded coordinates with consent", () => {
    const r = onboardingSchema.parse({ fullName: "Asha", latitude: "18.5204", longitude: "73.8567", locationConsent: "on" });
    expect(r).toMatchObject({ latitude: 18.52, longitude: 73.86, locationConsent: true });
  });
  it("normalises phone and allows it to be empty", () => {
    expect(onboardingSchema.parse({ fullName: "Asha", phone: "98765 43210" }).phone).toBe("+919876543210");
    expect(onboardingSchema.parse({ fullName: "Asha", phone: "" }).phone).toBeNull();
    expect(onboardingSchema.safeParse({ fullName: "Asha", phone: "123" }).success).toBe(false);
  });
  it("turns empty optional text into null", () => {
    const r = onboardingSchema.parse({ fullName: "Asha", city: "  ", locationLabel: "" });
    expect(r.city).toBeNull();
    expect(r.locationLabel).toBeNull();
  });
});

describe("phone sign-in", () => {
  it("normalises an Indian mobile number", () => {
    expect(phoneSignInSchema.parse({ phone: "98765 43210" }).phone).toBe("+919876543210");
    expect(phoneSignInSchema.safeParse({ phone: "12345" }).success).toBe(false);
    expect(phoneSignInSchema.safeParse({ phone: "+1 415 555 0100" }).success).toBe(false);
  });
  it("accepts only a 6-digit code for a normalised number", () => {
    expect(phoneCodeSchema.safeParse({ phone: "+919876543210", code: "123456" }).success).toBe(true);
    expect(phoneCodeSchema.safeParse({ phone: "+919876543210", code: "12345" }).success).toBe(false);
    expect(phoneCodeSchema.safeParse({ phone: "9876543210", code: "123456" }).success).toBe(false);
  });
});
