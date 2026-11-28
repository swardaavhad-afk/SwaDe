import "server-only";
import { QuotaCooldown } from "@/domain/ai/cooldown";
import { serverEnv } from "@/lib/env";
import type { AiProvider } from "./provider";

/**
 * Provider selection (AI_PROVIDER):
 *   gemini    → GEMINI_API_KEY (default for development: free tier)
 *   anthropic → ANTHROPIC_API_KEY (optional alternative)
 *   openai    → interface only, no adapter yet → AI unavailable
 *   none      → AI unavailable
 *
 * Adapters are loaded lazily with dynamic import, so an unused vendor SDK is
 * never loaded at runtime. Server-only: keys never reach the client bundle.
 * Callers must handle null by falling back to rule-based behaviour.
 */

/**
 * Shared circuit breaker for the active provider (per server instance).
 * Tripped by quota errors (429) and by setup errors (401/403: bad key, or a
 * project not eligible for the tier), so a broken provider isn't called on
 * every message. Each has its own honest note in the engine.
 */
export const quotaCooldown = new QuotaCooldown();
export const configCooldown = new QuotaCooldown(5 * 60_000, 30 * 60_000);

export type ProviderName = "gemini" | "anthropic";

export function configuredProviderName(): ProviderName | null {
  const env = serverEnv();
  if (env.AI_PROVIDER === "gemini" && env.GEMINI_API_KEY) return "gemini";
  if (env.AI_PROVIDER === "anthropic" && env.ANTHROPIC_API_KEY) return "anthropic";
  return null;
}

/**
 * Cheap, synchronous check (no SDK loaded): a provider is configured AND it
 * hasn't just rejected us as unauthorised/ineligible. Drives both whether we
 * call the AI and what the UI says, so the UI never promises an assistant
 * that isn't working. (Quota pauses are short and reported per message.)
 */
export function isAiAvailable(): boolean {
  return configuredProviderName() !== null && !configCooldown.isActive();
}

let providerPromise: Promise<AiProvider | null> | null = null;

export function getAiProvider(): Promise<AiProvider | null> {
  providerPromise ??= (async () => {
    const env = serverEnv();
    switch (configuredProviderName()) {
      case "gemini": {
        const { GeminiProvider } = await import("./gemini");
        return new GeminiProvider({
          apiKey: env.GEMINI_API_KEY!,
          tier: env.GEMINI_TIER,
          fastModel: env.AI_MODEL_FAST,
          smartModel: env.AI_MODEL_SMART,
        });
      }
      case "anthropic": {
        const { AnthropicProvider } = await import("./anthropic");
        return new AnthropicProvider({
          apiKey: env.ANTHROPIC_API_KEY!,
          fastModel: env.AI_MODEL_FAST,
          smartModel: env.AI_MODEL_SMART,
        });
      }
      default:
        return null;
    }
  })();
  return providerPromise;
}
