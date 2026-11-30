import { z } from "zod";
import { normalizeIndianMobile } from "@/domain/auth/schemas";

/**
 * Provider record input. Every record must say how it was obtained and carry
 * the provider's consent to be listed and contacted. Nothing is scraped or
 * inferred: all values come from the provider (directly or via SwaDe staff).
 */
export const PROVIDER_SOURCES = ["operator_onboarding", "self_registration", "partnership", "permitted_source"] as const;
export type ProviderSource = (typeof PROVIDER_SOURCES)[number];

export const SOURCE_LABELS: Record<ProviderSource, string> = {
  operator_onboarding: "Added by the SwaDe team with the provider's consent",
  self_registration: "Registered by the provider",
  partnership: "From a SwaDe partner, with the provider's consent",
  permitted_source: "From a permitted data source",
};

const clean = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/\s+/g, " "));

const optional = (max: number) =>
  clean(max)
    .optional()
    .transform((v) => (v ? v : null));

export const providerInputSchema = z.object({
  businessName: clean(120).pipe(z.string().min(2, "Enter the business name.")),
  contactName: optional(120),
  phone: z
    .string()
    .trim()
    .transform((v, ctx) => {
      const n = normalizeIndianMobile(v);
      if (!n) {
        ctx.addIssue({
          code: "custom",
          message: "Enter a 10-digit Indian mobile number.",
        });
        return z.NEVER;
      }
      return n;
    }),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .optional()
    .transform((v) => (v ? v : null))
    .pipe(z.union([z.null(), z.email("Enter a valid email address.")])),
  description: optional(600),
  // Category ids are checked against the active catalog in the database by the server.
  categories: z
    .array(z.string().regex(/^[a-z_]{2,40}$/, "Unknown service."))
    .min(1, "Choose at least one service.")
    .max(12, "Choose up to 12 services.")
    .transform((cs) => [...new Set(cs)]),
  subcategoryIds: z.array(z.uuid()).max(60).default([]),
  serviceDetails: optional(400),
  languages: z
    .string()
    .optional()
    .transform((v) =>
      (v ?? "")
        .split(",")
        .map((x) => x.trim().replace(/\s+/g, " "))
        .filter(Boolean),
    )
    .pipe(z.array(z.string().max(30, "Keep each language under 30 characters.")).max(8, "List up to 8 languages.")),
  yearsInBusiness: z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (!v || !v.trim()) return null;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n > 80) {
        ctx.addIssue({
          code: "custom",
          message: "Enter years as a whole number from 0 to 80.",
        });
        return z.NEVER;
      }
      return n;
    }),
  workingHours: optional(200),
  // Optional base location (map pin) and how far the provider travels.
  baseLat: z.string().optional(),
  baseLng: z.string().optional(),
  serviceRadiusKm: z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (!v || !v.trim()) return 5;
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0.5 || n > 50) {
        ctx.addIssue({
          code: "custom",
          message: "Enter a distance from 0.5 to 50 km.",
        });
        return z.NEVER;
      }
      return Math.round(n * 10) / 10;
    }),
  acceptsScheduling: z
    .string()
    .optional()
    .transform((v) => v === "yes"),
  // Optional when a base location is pinned (distance matching works anywhere); see withBase.
  areaSlugs: z.array(z.string().regex(/^[a-z0-9-]{2,60}$/)).max(50).default([]),
  consent: z.literal("yes", {
    message: "The provider must agree to be listed and contacted by SwaDe.",
  }),
});

/**
 * Both coordinates or neither, within range; rounded to 5 decimals. A provider
 * needs a base location (found by distance, anywhere) or at least one listed area.
 */
export function withBase<T extends { baseLat?: string; baseLng?: string; areaSlugs: string[] }>(v: T, ctx: z.RefinementCtx) {
  const lat = v.baseLat?.trim() ?? "";
  const lng = v.baseLng?.trim() ?? "";
  if (!lat && !lng) {
    if (v.areaSlugs.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["baseLat"],
        message: "Pin the base location on the map (or choose an area served) so customers nearby can find this business.",
      });
      return z.NEVER;
    }
    return { ...v, base: null };
  }
  const a = Number(lat);
  const b = Number(lng);
  if (!lat || !lng || !Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) {
    ctx.addIssue({
      code: "custom",
      path: ["baseLat"],
      message: "Pick the base location on the map again.",
    });
    return z.NEVER;
  }
  return {
    ...v,
    base: { lat: Math.round(a * 1e5) / 1e5, lng: Math.round(b * 1e5) / 1e5 },
  };
}

export const operatorProviderSchema = providerInputSchema.extend({
  source: z.enum(["operator_onboarding", "partnership", "permitted_source"], {
    message: "Choose how this record was obtained.",
  }),
  sourceNote: clean(500).pipe(z.string().min(5, "Describe how you got these details and how the provider gave consent.")),
});

export const selfProviderSchema = providerInputSchema.transform(withBase);
export const staffProviderSchema = operatorProviderSchema.transform(withBase);

export type ProviderInput = z.output<typeof selfProviderSchema>;
export type OperatorProviderInput = z.output<typeof staffProviderSchema>;

/** How long a confirmed "available now" lasts (DB caps it at 8 h). */
export const AVAILABILITY_HOURS = [1, 2, 4, 8] as const;

export const LISTING_STATUSES = ["pending", "listed", "unlisted", "rejected"] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

const LISTING_TRANSITIONS: Record<ListingStatus, readonly ListingStatus[]> = {
  pending: ["listed", "rejected"],
  listed: ["unlisted"],
  unlisted: ["listed", "rejected"],
  rejected: [],
};

export function canChangeListing(from: ListingStatus, to: ListingStatus): boolean {
  return LISTING_TRANSITIONS[from].includes(to);
}
