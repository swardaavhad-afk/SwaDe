import { z } from "zod";

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")).pipe(z.string().max(254));

export const passwordSchema = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(72, "Use at most 72 characters."); // bcrypt limit used by Supabase Auth

export const fullNameSchema = z
  .string()
  .trim()
  .min(1, "Tell us your name.")
  .max(120, "That name is too long.")
  .transform((s) => s.replace(/\s+/g, " "));

export const signUpSchema = z.object({
  fullName: fullNameSchema,
  email: emailSchema,
  password: passwordSchema,
});

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password.").max(72),
});

export const magicLinkSchema = z.object({ email: emailSchema });

/**
 * Normalise an Indian mobile number to E.164 (+91XXXXXXXXXX).
 * Accepts "98765 43210", "+91-98765-43210", "0919876543210", "919876543210".
 * Returns null when it is not a valid Indian mobile number.
 */
export function normalizeIndianMobile(input: string): string | null {
  let digits = input.replace(/[\s\-().]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  if (!/^\d+$/.test(digits)) return null;
  if (digits.length === 13 && digits.startsWith("091")) digits = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return `+91${digits}`;
}

/** Mobile sign-in: an Indian number, normalised to E.164 (Supabase Phone Auth). */
export const phoneSignInSchema = z.object({
  phone: z
    .string()
    .trim()
    .transform((v, ctx) => {
      const n = normalizeIndianMobile(v);
      if (!n) {
        ctx.addIssue({ code: "custom", message: "Enter a valid 10-digit Indian mobile number." });
        return z.NEVER;
      }
      return n;
    }),
});

export const phoneCodeSchema = z.object({
  phone: z.string().regex(/^\+91[6-9]\d{9}$/, "Start again with your mobile number."),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code from the SMS."),
});

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

export const onboardingSchema = z
  .object({
    fullName: fullNameSchema,
    phone: z
      .string()
      .trim()
      .optional()
      .transform((v, ctx) => {
        if (!v) return null;
        const n = normalizeIndianMobile(v);
        if (!n) {
          ctx.addIssue({ code: "custom", message: "Enter a 10-digit Indian mobile number." });
          return z.NEVER;
        }
        return n;
      }),
    preferredLanguage: z.enum(["en", "hi"]).default("en"),
    locationLabel: optionalText(200),
    city: optionalText(80),
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    locationConsent: z
      .enum(["on", "true"])
      .optional()
      .transform((v) => v !== undefined),
  })
  .transform((v) => {
    // Coordinates are kept only with explicit consent, and rounded to ~1 km.
    const hasCoords = v.latitude !== undefined && v.longitude !== undefined && v.locationConsent;
    return {
      ...v,
      latitude: hasCoords ? Math.round(v.latitude! * 100) / 100 : null,
      longitude: hasCoords ? Math.round(v.longitude! * 100) / 100 : null,
      locationConsent: hasCoords,
    };
  });

export type OnboardingInput = z.output<typeof onboardingSchema>;

/**
 * Only allow same-site relative paths as post-auth redirect targets
 * (prevents open redirects via ?next=https://evil.example).
 */
export function safeNextPath(next: string | null | undefined, fallback = "/app"): string {
  if (!next) return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (/[\r\n]/.test(next)) return fallback;
  try {
    const u = new URL(next, "http://local.invalid");
    if (u.origin !== "http://local.invalid") return fallback;
    return `${u.pathname}${u.search}${u.hash}`;
  } catch {
    return fallback;
  }
}

/** Collapse zod issues into a { field: message } map for forms. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}
