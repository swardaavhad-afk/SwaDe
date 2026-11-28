import { describe, expect, it } from "vitest";
import {
  withLiveAvailability,
  availabilityLabel,
  chooseRadius,
  distanceLabel,
  isValidPoint,
  rankNearby,
  roundPoint,
  scoreEntry,
  type NearbyEntry,
} from "./nearby";

const e = (over: Partial<NearbyEntry>): NearbyEntry => ({
  id: "p",
  businessName: "P",
  description: null,
  source: "operator_onboarding",
  verificationStatus: "unverified",
  listedAt: "2026-11-01T00:00:00Z",
  serviceDetails: null,
  subcategories: [],
  languages: [],
  yearsInBusiness: null,
  workingHours: null,
  distanceKm: 2,
  approxLat: 20.02,
  approxLng: 73.82,
  availability: "service_area",
  availableUntil: null,
  availabilityConfirmedAt: null,
  availabilityConfirmedBy: null,
  matchType: "distance",
  areaLabel: null,
  ...over,
});

describe("location helpers", () => {
  it("rounds to ~110 m before storage", () => {
    expect(roundPoint({ lat: 20.0240143, lng: 73.8206889 })).toEqual({ lat: 20.024, lng: 73.821 });
  });
  it("validates points", () => {
    expect(isValidPoint({ lat: 20, lng: 73 })).toBe(true);
    expect(isValidPoint({ lat: 91, lng: 0 })).toBe(false);
    expect(isValidPoint({ lat: Number.NaN, lng: 0 })).toBe(false);
    expect(isValidPoint(null)).toBe(false);
  });
});

describe("radius expansion", () => {
  it("stops at the smallest radius with enough options", () => {
    const entries = [e({ distanceKm: 1 }), e({ distanceKm: 2.5 }), e({ distanceKm: 5 }), e({ distanceKm: 20 })];
    expect(chooseRadius(entries)).toBe(6);
  });
  it("widens to the maximum when there aren't enough", () => {
    expect(chooseRadius([e({ distanceKm: 1 })])).toBe(25);
    expect(chooseRadius([], 50)).toBe(50);
  });
  it("counts area-based matches at every radius", () => {
    expect(chooseRadius([e({ distanceKm: null, matchType: "area" }), e({ distanceKm: 1 }), e({ distanceKm: 2 })])).toBe(3);
  });
});

describe("ranking is not proximity alone", () => {
  it("a confirmed-available provider a bit farther away outranks an unconfirmed one next door", () => {
    const near = e({ id: "near", distanceKm: 0.5 });
    const available = e({ id: "avail", distanceKm: 3, availability: "available_now", availableUntil: "2099-01-01T00:00:00Z" });
    expect(rankNearby([near, available], 6).map((x) => x.id)).toEqual(["avail", "near"]);
  });

  it("distance still matters between otherwise equal providers", () => {
    expect(rankNearby([e({ id: "far", distanceKm: 5 }), e({ id: "close", distanceKm: 1 })], 6).map((x) => x.id)).toEqual(["close", "far"]);
  });

  it("excludes providers beyond the chosen radius", () => {
    expect(rankNearby([e({ distanceKm: 10 })], 6)).toEqual([]);
  });

  it("missing reliability and feedback data score neutral, never invented", () => {
    expect(scoreEntry(e({ responseRate: null, feedbackScore: null }), 6)).toBe(scoreEntry(e({}), 6));
    expect(scoreEntry(e({ responseRate: 1 }), 6)).toBeGreaterThan(scoreEntry(e({}), 6));
  });

  it("verification adds weight only when actually verified", () => {
    expect(scoreEntry(e({ verificationStatus: "verified" }), 6)).toBeGreaterThan(scoreEntry(e({ verificationStatus: "submitted" }), 6));
  });
});

describe("honest labels", () => {
  const now = new Date("2026-11-28T10:00:00Z");
  it("'available now' needs a live confirmation", () => {
    expect(availabilityLabel({ availability: "available_now", availableUntil: "2026-11-28T12:00:00Z", availabilityConfirmedBy: "provider" }, now)).toContain(
      "Available now until",
    );
    // Expired confirmation is never shown as live.
    expect(
      availabilityLabel({ availability: "available_now", availableUntil: "2026-11-28T09:00:00Z", availabilityConfirmedBy: "provider" }, now),
    ).not.toContain("Available now");
  });
  it("scheduling and service-area wording", () => {
    expect(availabilityLabel({ availability: "scheduling", availableUntil: null, availabilityConfirmedBy: null }, now)).toBe(
      "Accepts scheduled requests (provider-stated)",
    );
    expect(availabilityLabel({ availability: "service_area", availableUntil: null, availabilityConfirmedBy: null }, now)).toBe(
      "Serves this area: availability not confirmed",
    );
  });
  it("distance wording never shows exact positions", () => {
    expect(distanceLabel({ distanceKm: 0.4, areaLabel: null })).toBe("Under 1 km away");
    expect(distanceLabel({ distanceKm: 2.36, areaLabel: null })).toBe("About 2.4 km away");
    expect(distanceLabel({ distanceKm: null, areaLabel: "Amrutdham, Nashik" })).toBe("Serves Amrutdham, Nashik");
  });
});

describe("withLiveAvailability", () => {
  const snap = { availability: "available_now" as const, availableUntil: "2026-11-28T22:00:00Z", availabilityConfirmedBy: "provider" as const };
  it("uses the provider's current availability over the stored snapshot", () => {
    const live = { p1: { availability: "service_area" as const, availableUntil: null, availabilityConfirmedBy: null } };
    expect(withLiveAvailability(snap, "p1", live).availability).toBe("service_area");
  });
  it("never keeps 'available now' for a provider no longer found", () => {
    expect(withLiveAvailability(snap, "gone", {})).toMatchObject({ availability: "service_area", availableUntil: null });
  });
  it("leaves the snapshot alone when live data couldn't be read", () => {
    expect(withLiveAvailability(snap, "p1", null)).toBe(snap);
  });
});
