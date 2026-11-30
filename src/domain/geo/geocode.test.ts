import { describe, expect, it } from "vitest";
import { cleanPlaceQuery, isGeneratedLabel, parseNominatim, placeQueries } from "./geocode";

describe("cleanPlaceQuery", () => {
  it("keeps a plain locality", () => {
    expect(cleanPlaceQuery("Andheri West, Mumbai")).toBe("Andheri West, Mumbai");
  });
  it("removes phone numbers, emails and doorstep parts", () => {
    const q = cleanPlaceQuery("Flat 12B, Sai Residency, Kothrud, Pune 411038, call 9876543210, me@example.com");
    expect(q).not.toMatch(/9876543210|example|12B|Flat/i);
    expect(q).toContain("Kothrud, Pune 411038");
  });
  it("drops the approximate marker SwaDe adds", () => {
    expect(cleanPlaceQuery("Amrutdham, Nashik (approximate)")).toBe("Amrutdham, Nashik");
  });
  it("returns null when nothing useful is left", () => {
    expect(cleanPlaceQuery("")).toBeNull();
    expect(cleanPlaceQuery(null)).toBeNull();
    expect(cleanPlaceQuery("9876543210")).toBeNull();
    expect(cleanPlaceQuery("ab")).toBeNull();
  });
  it("caps the length", () => {
    expect(cleanPlaceQuery("Pune ".repeat(100))!.length).toBeLessThanOrEqual(120);
  });
});

describe("isGeneratedLabel", () => {
  it("recognises SwaDe's own labels", () => {
    expect(isGeneratedLabel("My current location (approximate)")).toBe(true);
    expect(isGeneratedLabel("Location pinned on the map")).toBe(true);
    expect(isGeneratedLabel("Baner, Pune")).toBe(false);
  });
});

describe("parseNominatim", () => {
  it("rounds points and shortens labels", () => {
    const r = parseNominatim([
      { lat: "19.1196772", lon: "72.8464990", display_name: "Andheri West, K/W Ward, Mumbai, Mumbai Suburban, Maharashtra, 400058, India" },
    ]);
    expect(r).toEqual([{ lat: 19.12, lng: 72.846, label: "Andheri West, K/W Ward, Mumbai, Mumbai Suburban" }]);
  });
  it("drops invalid items and duplicates, and honours the limit", () => {
    const r = parseNominatim(
      [
        { lat: "x", lon: "1", display_name: "Bad" },
        { lat: "91", lon: "1", display_name: "Out of range" },
        { lat: "18.5", lon: "73.8", display_name: "Pune, Maharashtra, India" },
        { lat: "18.51", lon: "73.81", display_name: "Pune, Maharashtra, India" },
        { lat: "20", lon: "73", display_name: "Nashik, Maharashtra" },
        { lat: "21", lon: "79", display_name: "Nagpur, Maharashtra" },
      ],
      2,
    );
    expect(r.map((x) => x.label)).toEqual(["Pune, Maharashtra", "Nashik, Maharashtra"]);
  });
  it("returns nothing for a non-array", () => {
    expect(parseNominatim({ error: "x" })).toEqual([]);
  });
});

describe("placeQueries", () => {
  it("adds the saved city to a bare locality, then falls back to the plain text", () => {
    expect(placeQueries("Amrutdham", "Nashik")).toEqual(["Amrutdham, Nashik", "Amrutdham"]);
  });
  it("doesn't add the city when the text already names it, or there is none", () => {
    expect(placeQueries("Baner, Pune", "pune")).toEqual(["Baner, Pune"]);
    expect(placeQueries("Baner, Pune", null)).toEqual(["Baner, Pune"]);
  });
  it("uses text that already names a place and city as given, even if it's another city", () => {
    expect(placeQueries("Baner, Pune", "Nashik")).toEqual(["Baner, Pune"]);
  });
  it("returns nothing for unusable text", () => {
    expect(placeQueries("9876543210", "Pune")).toEqual([]);
  });
});
