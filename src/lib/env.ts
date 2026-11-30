import { z } from "zod";

/**
 * Environment configuration.
 *
 * Every integration is optional at boot: the app must run locally with zero
 * credentials and report honestly which capabilities are unavailable.
 * Never import server-only values into client components — use
 * `publicEnv` there.
 */

const optionalString = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined));

const publicSchema = z.object({
  NEXT_PUBLIC_SITE_URL: optionalString,
  NEXT_PUBLIC_SUPABASE_URL: optionalString.pipe(z.string().url().optional()),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optionalString,
  NEXT_PUBLIC_CONTACT_EMAIL: optionalString.pipe(z.string().email().optional()),
  // Map tiles (Leaflet). Default: OpenStreetMap's standard tiles, fine for a
  // low-traffic pilot under its usage policy; switch to a provider for scale.
  NEXT_PUBLIC_MAP_TILE_URL: optionalString,
  NEXT_PUBLIC_MAP_ATTRIBUTION: optionalString,
});

const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: optionalString,
  AI_PROVIDER: z.enum(["gemini", "anthropic", "openai", "none"]).optional().default("none"),
  GEMINI_API_KEY: optionalString,
  // "free" (default): Google may use content to improve products and humans may review it,
  // so only test data should be sent. Switch to "paid" once billing is enabled on the project.
  GEMINI_TIER: z.enum(["free", "paid"]).optional().default("free"),
  ANTHROPIC_API_KEY: optionalString,
  OPENAI_API_KEY: optionalString,
  // Model routing (applies to the selected provider): a low-cost model for routine
  // turns, a stronger one for escalation. Defaults are set per provider.
  AI_MODEL_FAST: optionalString,
  AI_MODEL_SMART: optionalString,
  // Hard limits on AI calls (cost control and abuse protection).
  AI_MAX_CALLS_PER_TASK: z.coerce.number().int().positive().optional().default(30),
  AI_MAX_CALLS_PER_USER_PER_DAY: z.coerce.number().int().positive().optional().default(100),
  // Diagnostics: "1" logs each Supabase request (method, path, status, ms). Off by default.
  SWADE_TIMING: z.enum(["1", "0"]).optional(),
  RAZORPAY_KEY_ID: optionalString,
  RAZORPAY_KEY_SECRET: optionalString,
  RESEND_API_KEY: optionalString,
  // Place search (OpenStreetMap Nominatim). Default: the public instance (1 req/s policy).
  NOMINATIM_URL: optionalString.pipe(z.string().url().optional()),
  // Optional contact address sent with lookups, as Nominatim's policy recommends.
  NOMINATIM_EMAIL: optionalString.pipe(z.string().email().optional()),
});

export type PublicEnv = z.infer<typeof publicSchema>;
export type ServerEnv = z.infer<typeof serverSchema>;

// Next.js inlines NEXT_PUBLIC_* only when referenced literally.
export const publicEnv: PublicEnv = publicSchema.parse({
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  NEXT_PUBLIC_CONTACT_EMAIL: process.env.NEXT_PUBLIC_CONTACT_EMAIL,
  NEXT_PUBLIC_MAP_TILE_URL: process.env.NEXT_PUBLIC_MAP_TILE_URL,
  NEXT_PUBLIC_MAP_ATTRIBUTION: process.env.NEXT_PUBLIC_MAP_ATTRIBUTION,
});

let cachedServerEnv: ServerEnv | null = null;

/** Server-only. Throws if called in the browser. */
export function serverEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("serverEnv() must not be called in the browser");
  }
  cachedServerEnv ??= serverSchema.parse(process.env);
  return cachedServerEnv;
}
