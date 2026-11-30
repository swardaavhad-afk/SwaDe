import { describe, expect, it } from "vitest";
import { buildComparison, coverageFor, matchArea, rankProviders, type DirectoryEntry } from "./matching";
import {
  canChangeListing,
  operatorProviderSchema,
  providerInputSchema,
  selfProviderSchema,
  SOURCE_LABELS,
  staffProviderSchema,
} from "./schemas";

const amrutdham = {
  slug: "nashik-amrutdham",
  locality: "Amrutdham",
  city: "Nashik",
};
const panchavati = {
  slug: "nashik-panchavati",
  locality: "Panchavati",
  city: "Nashik",
};

const entry = (over: Partial<DirectoryEntry>): DirectoryEntry => ({
  id: "p1",
  businessName: "Provider One",
  description: null,
  source: "operator_onboarding",
  verificationStatus: "unverified",
  listedAt: "2026-11-28T10:00:00Z",
  serviceDetails: null,
  areas: [amrutdham],
  ...over,
});

describe("matchArea", () => {
  it("matches locality before city, case- and punctuation-insensitively", () => {
    expect(matchArea("Amrutdham, Nashik", amrutdham)).toBe("locality");
    expect(matchArea("near amrutdham chowk", amrutdham)).toBe("locality");
    expect(matchArea("Panchavati, Nashik", amrutdham)).toBe("city");
    expect(matchArea("NASHIK", amrutdham)).toBe("city");
    expect(matchArea("Pune", amrutdham)).toBeNull();
  });

  it("matches whole words only", () => {
    expect(matchArea("Nashikroad", amrutdham)).toBeNull();
  });
});

describe("rankProviders", () => {
  it("puts locality matches first, then city matches, and excludes others", () => {
    const ranked = rankProviders("Amrutdham, Nashik", [
      entry({
        id: "city",
        areas: [panchavati],
        listedAt: "2026-11-01T00:00:00Z",
      }),
      entry({
        id: "local",
        areas: [amrutdham],
        listedAt: "2026-11-20T00:00:00Z",
      }),
      entry({
        id: "pune",
        areas: [{ slug: "pune-baner", locality: "Baner", city: "Pune" }],
      }),
    ]);
    expect(ranked.map((m) => [m.provider.id, m.level])).toEqual([
      ["local", "locality"],
      ["city", "city"],
    ]);
  });

  it("returns nothing for an empty directory", () => {
    expect(rankProviders("Amrutdham, Nashik", [])).toEqual([]);
  });
});

describe("coverageFor", () => {
  it("reports whether SwaDe serves a location", () => {
    expect(coverageFor("Amrutdham", [amrutdham])).toBe("locality");
    expect(coverageFor("Satpur, Nashik", [amrutdham])).toBe("city");
    expect(coverageFor("Kothrud, Pune", [amrutdham])).toBeNull();
  });
});

describe("buildComparison", () => {
  it("shows only provider-stated facts and says when something is unknown", () => {
    const [row] = buildComparison(rankProviders("Amrutdham", [entry({})]), SOURCE_LABELS);
    expect(row).toMatchObject({
      name: "Provider One",
      price: "Not stated: ask for a quote",
      verification: "Not verified yet",
      ratings: "No ratings yet",
      offer: "Not stated",
      source: "Added by the SwaDe team with the provider's consent",
    });
  });

  it("labels prices as provider-stated", () => {
    const [row] = buildComparison(rankProviders("Amrutdham", [entry({ serviceDetails: "Visit charge ₹200" })]), SOURCE_LABELS);
    expect(row!.price).toBe("Provider says: Visit charge ₹200");
  });

  it("flags city-level matches as not confirmed for the locality", () => {
    const [row] = buildComparison(rankProviders("Amrutdham, Nashik", [entry({ areas: [panchavati] })]), SOURCE_LABELS);
    expect(row!.match).toContain("not confirmed for your locality");
  });
});

describe("provider input", () => {
  const valid = {
    businessName: "  Shree   Plumbing Works ",
    phone: "98765 43210",
    categories: ["plumbing"],
    areaSlugs: ["nashik-amrutdham"],
    consent: "yes",
  };

  it("normalises and accepts a valid registration", () => {
    const r = providerInputSchema.parse(valid);
    expect(r.businessName).toBe("Shree Plumbing Works");
    expect(r.phone).toBe("+919876543210");
    expect(r.email).toBeNull();
  });

  it("requires consent, a valid phone and a known service", () => {
    // Malformed ids fail here; well-formed but unknown ids are rejected by the server against the DB catalog.
    const r = providerInputSchema.safeParse({
      ...valid,
      consent: undefined,
      phone: "123",
      categories: ["Space Ships!"],
      areaSlugs: [],
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      const msgs = r.error.issues.map((i) => i.message);
      expect(msgs).toEqual(
        expect.arrayContaining([
          "The provider must agree to be listed and contacted by SwaDe.",
          "Enter a 10-digit Indian mobile number.",
          "Unknown service.",
        ]),
      );
    }
  });

  it("needs a base location or a listed area, so customers can find the provider", () => {
    const none = selfProviderSchema.safeParse({ ...valid, areaSlugs: [], baseLat: "", baseLng: "" });
    expect(none.success).toBe(false);
    if (!none.success) expect(none.error.issues[0]?.path).toEqual(["baseLat"]);
    // Anywhere in India with a pinned base location and no listed area.
    const pinned = selfProviderSchema.safeParse({ ...valid, areaSlugs: [], baseLat: "18.5590", baseLng: "73.7868" });
    expect(pinned.success).toBe(true);
    if (pinned.success) expect(pinned.data.base).toEqual({ lat: 18.559, lng: 73.7868 });
    expect(selfProviderSchema.safeParse({ ...valid, baseLat: "", baseLng: "" }).success).toBe(true);
  });

  it("staff entries must record the source and how consent was given", () => {
    expect(
      operatorProviderSchema.safeParse({
        ...valid,
        source: "operator_onboarding",
        sourceNote: "",
      }).success,
    ).toBe(false);
    expect(
      operatorProviderSchema.safeParse({
        ...valid,
        source: "scraped" as never,
        sourceNote: "from a website",
      }).success,
    ).toBe(false);
    expect(
      operatorProviderSchema.safeParse({
        ...valid,
        source: "operator_onboarding",
        sourceNote: "Met at Amrutdham market, agreed to be listed",
      }).success,
    ).toBe(true);
  });
});

describe("listing status", () => {
  it("only allows reviewed transitions", () => {
    expect(canChangeListing("pending", "listed")).toBe(true);
    expect(canChangeListing("listed", "unlisted")).toBe(true);
    expect(canChangeListing("rejected", "listed")).toBe(false);
    expect(canChangeListing("pending", "unlisted")).toBe(false);
  });
});

describe("provider profile (provider-stated)", () => {
  const valid = {
    businessName: "Shree Services",
    phone: "9876543210",
    categories: ["electrical", "plumbing"],
    areaSlugs: ["nashik-amrutdham"],
    consent: "yes",
  };

  it("parses languages, years and hours", () => {
    const r = providerInputSchema.parse({
      ...valid,
      languages: "Marathi, Hindi ,  English",
      yearsInBusiness: "12",
      workingHours: "Mon-Sat 9am-7pm",
    });
    expect(r.languages).toEqual(["Marathi", "Hindi", "English"]);
    expect(r.yearsInBusiness).toBe(12);
    expect(r.workingHours).toBe("Mon-Sat 9am-7pm");
  });

  it("rejects impossible values", () => {
    expect(providerInputSchema.safeParse({ ...valid, yearsInBusiness: "200" }).success).toBe(false);
    expect(
      providerInputSchema.safeParse({
        ...valid,
        languages: Array(9).fill("x").join(","),
      }).success,
    ).toBe(false);
  });

  it("supports multiple categories per provider", () => {
    expect(providerInputSchema.parse(valid).categories).toEqual(["electrical", "plumbing"]);
  });

  it("comparison labels profile details as provider-stated", () => {
    const [row] = buildComparison(
      rankProviders("Amrutdham", [
        entry({
          workingHours: "Mon-Sat 9-7",
          yearsInBusiness: 8,
          languages: ["Marathi"],
          subcategories: ["Leak repair"],
        }),
      ]),
      SOURCE_LABELS,
    );
    expect(row).toMatchObject({
      hours: "Provider says: Mon-Sat 9-7",
      experience: "Provider says: 8 years",
      languages: "Marathi",
      specialities: "Leak repair",
    });
  });
});

describe("provider base location and reach", () => {
  const base = {
    businessName: "Base Test",
    phone: "9876543210",
    categories: ["plumbing"],
    areaSlugs: ["nashik-amrutdham"],
    consent: "yes",
  };
  it("is optional; defaults to 5 km radius and no scheduling", () => {
    const r = selfProviderSchema.parse(base);
    expect(r).toMatchObject({
      base: null,
      serviceRadiusKm: 5,
      acceptsScheduling: false,
    });
  });
  it("needs both coordinates, in range, and rounds them", () => {
    expect(
      selfProviderSchema.parse({
        ...base,
        baseLat: "20.0240143",
        baseLng: "73.8206889",
      }).base,
    ).toEqual({ lat: 20.02401, lng: 73.82069 });
    expect(selfProviderSchema.safeParse({ ...base, baseLat: "20.02" }).success).toBe(false);
    expect(selfProviderSchema.safeParse({ ...base, baseLat: "95", baseLng: "73" }).success).toBe(false);
  });
  it("limits the service radius to 0.5–50 km", () => {
    expect(selfProviderSchema.safeParse({ ...base, serviceRadiusKm: "60" }).success).toBe(false);
    expect(
      selfProviderSchema.parse({
        ...base,
        serviceRadiusKm: "8",
        acceptsScheduling: "yes",
      }),
    ).toMatchObject({ serviceRadiusKm: 8, acceptsScheduling: true });
  });
  it("staff schema keeps the source rules", () => {
    expect(
      staffProviderSchema.safeParse({
        ...base,
        source: "operator_onboarding",
        sourceNote: "",
      }).success,
    ).toBe(false);
  });
});
