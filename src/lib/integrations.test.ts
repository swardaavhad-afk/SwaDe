import { describe, expect, it } from "vitest";
import type { PublicEnv, ServerEnv } from "./env";
import { computeIntegrations } from "./integrations";

const pub: PublicEnv = {
  NEXT_PUBLIC_SITE_URL: undefined,
  NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
  NEXT_PUBLIC_CONTACT_EMAIL: undefined,
  NEXT_PUBLIC_MAP_TILE_URL: undefined,
  NEXT_PUBLIC_MAP_ATTRIBUTION: undefined,
};
const srv = (over: Partial<ServerEnv>): ServerEnv => ({
  SUPABASE_SERVICE_ROLE_KEY: undefined,
  AI_PROVIDER: "none",
  GEMINI_API_KEY: undefined,
  GEMINI_TIER: "free",
  ANTHROPIC_API_KEY: undefined,
  OPENAI_API_KEY: undefined,
  AI_MODEL_FAST: undefined,
  AI_MODEL_SMART: undefined,
  AI_MAX_CALLS_PER_TASK: 30,
  AI_MAX_CALLS_PER_USER_PER_DAY: 100,
  RAZORPAY_KEY_ID: undefined,
  RAZORPAY_KEY_SECRET: undefined,
  RESEND_API_KEY: undefined,
  ...over,
});

describe("computeIntegrations", () => {
  it("Gemini is configured with AI_PROVIDER=gemini and a key", () => {
    expect(computeIntegrations(pub, srv({ AI_PROVIDER: "gemini" })).ai).toBe("not_configured");
    expect(computeIntegrations(pub, srv({ AI_PROVIDER: "gemini", GEMINI_API_KEY: "k" })).ai).toBe("configured");
    // A key for a provider that isn't selected doesn't count.
    expect(computeIntegrations(pub, srv({ AI_PROVIDER: "anthropic", GEMINI_API_KEY: "k" })).ai).toBe("not_configured");
  });

  it("Anthropic is configured only with AI_PROVIDER=anthropic and a key", () => {
    expect(computeIntegrations(pub, srv({})).ai).toBe("not_configured");
    expect(computeIntegrations(pub, srv({ AI_PROVIDER: "anthropic" })).ai).toBe("not_configured");
    expect(computeIntegrations(pub, srv({ AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "k" })).ai).toBe("configured");
  });
  it("reports OpenAI honestly as not implemented, even with a key", () => {
    expect(computeIntegrations(pub, srv({ AI_PROVIDER: "openai", OPENAI_API_KEY: "k" })).ai).toBe("not_implemented");
  });
  it("payments and messaging are not implemented", () => {
    const r = computeIntegrations(pub, srv({}));
    expect([r.payments, r.sms, r.whatsapp, r.email]).toEqual(Array(4).fill("not_implemented"));
  });
  it("maps work with the default tiles (no key)", () => {
    expect(computeIntegrations(pub, srv({})).maps).toBe("configured");
  });
});
