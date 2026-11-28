import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { AiErrorCode, AiProvider, ModelTier, StructuredRequest, StructuredResult } from "./provider";

/**
 * Anthropic adapter (official SDK, Messages API with structured outputs).
 *
 * - Structured output: `beta.messages.parse` + `betaZodOutputFormat`, so the
 *   response is validated against the zod schema by the SDK.
 * - Server-side refusal fallback enabled for models that support it.
 * - The system prompt is a cached block (it never changes between calls).
 * - Effort is set explicitly: `low` on the fast tier, `medium` on the smart tier.
 */

const DEFAULT_MODELS: Record<ModelTier, string> = {
  fast: "claude-haiku-5-5",
  smart: "claude-opus-5-5",
};

// Models that accept the server-side `fallbacks` parameter (Claude API reference).
const SUPPORTS_FALLBACKS = new Set(["claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5", "claude-fable-5-2", "claude-fable-5-1"]);

export class AnthropicProvider implements AiProvider {
  readonly name = "anthropic";
  readonly unpaidTier = false;
  private client: Anthropic;
  private models: Record<ModelTier, string>;

  constructor(opts: { apiKey: string; fastModel?: string; smartModel?: string }) {
    // 20s per attempt, 1 SDK retry: chat turns must stay responsive.
    this.client = new Anthropic({ apiKey: opts.apiKey, timeout: 20_000, maxRetries: 1 });
    this.models = { fast: opts.fastModel ?? DEFAULT_MODELS.fast, smart: opts.smartModel ?? DEFAULT_MODELS.smart };
  }

  modelFor(tier: ModelTier): string {
    return this.models[tier];
  }

  async generateStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const model = this.modelFor(req.tier);
    const started = Date.now();
    const useFallbacks = SUPPORTS_FALLBACKS.has(model);
    try {
      const response = await this.client.beta.messages.parse({
        model,
        max_tokens: req.maxOutputTokens,
        system: [{ type: "text", text: req.system, cache_control: { type: "ephemeral" } }],
        messages: req.turns.map((t) => ({ role: t.role, content: t.content })),
        output_config: {
          format: betaZodOutputFormat(req.schema),
          effort: req.tier === "fast" ? "low" : "medium",
        },
        ...(useFallbacks ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
      });

      const meta = {
        provider: this.name,
        model: response.model ?? model,
        tier: req.tier,
        billing: "paid" as const,
        latencyMs: Date.now() - started,
        usage: {
          inputTokens: response.usage.input_tokens ?? 0,
          outputTokens: response.usage.output_tokens ?? 0,
          cacheReadTokens: response.usage.cache_read_input_tokens ?? 0,
          cacheWriteTokens: response.usage.cache_creation_input_tokens ?? 0,
        },
      };

      if (response.stop_reason === "refusal") return { ok: false, code: "refusal", retryable: false, meta };
      if (response.stop_reason === "max_tokens") return { ok: false, code: "truncated", retryable: true, meta };
      if (response.parsed_output == null) return { ok: false, code: "invalid_output", retryable: true, meta };
      return { ok: true, data: response.parsed_output as T, meta };
    } catch (error) {
      return { ok: false, ...classify(error), meta: null };
    }
  }
}

function classify(error: unknown): { code: AiErrorCode; retryable: boolean } {
  // Most specific first (SDK typed errors; never string-match messages).
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return { code: "auth", retryable: false };
  }
  if (error instanceof Anthropic.RateLimitError) return { code: "rate_limited", retryable: true };
  if (error instanceof Anthropic.BadRequestError) return { code: "bad_request", retryable: false };
  if (error instanceof Anthropic.APIConnectionTimeoutError) return { code: "timeout", retryable: true };
  if (error instanceof Anthropic.APIConnectionError) return { code: "unavailable", retryable: true };
  if (error instanceof Anthropic.APIError) {
    return { code: "unavailable", retryable: (error.status ?? 500) >= 500 };
  }
  // Zod/JSON parse failures from the parse helper.
  return { code: "invalid_output", retryable: true };
}
