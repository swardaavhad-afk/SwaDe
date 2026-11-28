import { publicEnv, serverEnv, type PublicEnv, type ServerEnv } from "./env";

/**
 * Honest capability report. UI and APIs consult this before offering a
 * feature, so nothing appears to work when its integration is missing.
 * Mirrors INTEGRATIONS.md — keep both in sync.
 */
export type IntegrationStatus = "configured" | "not_configured" | "not_implemented";

export interface IntegrationReport {
  auth: IntegrationStatus;
  database: IntegrationStatus;
  ai: IntegrationStatus;
  payments: IntegrationStatus;
  email: IntegrationStatus;
  sms: IntegrationStatus;
  whatsapp: IntegrationStatus;
  maps: IntegrationStatus;
}

/**
 * Phase 2 (Supabase Auth, onboarding, protected routes) is implemented.
 * Accounts are only offered when Supabase credentials are also configured
 * (see isAccountsAvailable). Set to false to hide all sign-in UI.
 */
export const ACCOUNTS_IMPLEMENTED = true;

export function computeIntegrations(pub: PublicEnv, srv: ServerEnv): IntegrationReport {
  const supabase: IntegrationStatus = !ACCOUNTS_IMPLEMENTED
    ? "not_implemented"
    : pub.NEXT_PUBLIC_SUPABASE_URL && pub.NEXT_PUBLIC_SUPABASE_ANON_KEY
      ? "configured"
      : "not_configured";
  // Implemented adapters: Gemini (src/server/ai/gemini.ts) and Anthropic (anthropic.ts).
  const ai: IntegrationStatus =
    srv.AI_PROVIDER === "openai"
      ? "not_implemented"
      : (srv.AI_PROVIDER === "gemini" && srv.GEMINI_API_KEY) || (srv.AI_PROVIDER === "anthropic" && srv.ANTHROPIC_API_KEY)
        ? "configured"
        : "not_configured";
  return {
    auth: supabase,
    database: supabase,
    ai,
    // The following have no implementation yet, regardless of credentials.
    payments: "not_implemented",
    email: "not_implemented",
    sms: "not_implemented",
    whatsapp: "not_implemented",
    // Map display (Leaflet + tiles). Works with the OpenStreetMap default; no key needed.
    maps: "configured",
  };
}

/** Server-only convenience. */
export function integrations(): IntegrationReport {
  return computeIntegrations(publicEnv, serverEnv());
}

/** Safe in the browser: only reads public values. */
export function isAccountsAvailable(): boolean {
  return ACCOUNTS_IMPLEMENTED && Boolean(publicEnv.NEXT_PUBLIC_SUPABASE_URL && publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}
