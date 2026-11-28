import "server-only";
import { GoogleGenAI } from "@google/genai";
import { classifyGeminiError, toGeminiSchema } from "./gemini-helpers";
import type { AiProvider, ModelTier, StructuredRequest, StructuredResult } from "./provider";

/**
 * Google Gemini adapter (official SDK `@google/genai`, Interactions API).
 *
 * - Structured output: `response_format` with a JSON Schema generated from the
 *   same zod schema the engine uses; the reply is re-validated with zod here.
 * - `store: false`: Google does not keep the interaction for later retrieval.
 * - Timeout per call, no SDK retries (the engine decides; retries burn quota),
 *   no automatic continuation (a truncated reply fails cleanly instead of
 *   making extra billed hops).
 *
 * Default models (verified against ai.google.dev / aistudio.google.com docs on
 * 2026-11-28 as Stable with a free tier): fast = gemini-3.5-flash-lite,
 * smart = gemini-3.8-flash. Override with AI_MODEL_FAST / AI_MODEL_SMART.
 */

const DEFAULT_MODELS: Record<ModelTier, string> = {
  fast: "gemini-3.5-flash-lite",
  smart: "gemini-3.8-flash",
};

const TIMEOUT_MS = 20_000;

export class GeminiProvider implements AiProvider {
  readonly name = "gemini";
  readonly unpaidTier: boolean;
  private client: GoogleGenAI;
  private models: Record<ModelTier, string>;

  constructor(opts: { apiKey: string; tier: "free" | "paid"; fastModel?: string; smartModel?: string }) {
    this.client = new GoogleGenAI({ apiKey: opts.apiKey });
    this.unpaidTier = opts.tier === "free";
    this.models = { fast: opts.fastModel ?? DEFAULT_MODELS.fast, smart: opts.smartModel ?? DEFAULT_MODELS.smart };
  }

  modelFor(tier: ModelTier): string {
    return this.models[tier];
  }

  async generateStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const model = this.modelFor(req.tier);
    const started = Date.now();
    try {
      const interaction = await this.client.interactions.create(
        {
          model,
          system_instruction: req.system,
          input: req.turns.map((t) =>
            t.role === "user"
              ? { type: "user_input" as const, content: [{ type: "text" as const, text: t.content }] }
              : { type: "model_output" as const, content: [{ type: "text" as const, text: t.content }] },
          ),
          response_format: { type: "text", mime_type: "application/json", schema: toGeminiSchema(req.schema) },
          generation_config: { max_output_tokens: req.maxOutputTokens },
          store: false,
          automatic_continuation: false,
        },
        { timeout_ms: TIMEOUT_MS, retries: { strategy: "none" } },
      );

      const usage = interaction.usage;
      const meta = {
        provider: this.name,
        model: typeof interaction.model === "string" ? interaction.model : model,
        tier: req.tier,
        billing: this.unpaidTier ? ("free" as const) : ("paid" as const),
        latencyMs: Date.now() - started,
        usage: {
          inputTokens: usage?.total_input_tokens ?? 0,
          // Thinking tokens are billed as output.
          outputTokens: (usage?.total_output_tokens ?? 0) + (usage?.total_thought_tokens ?? 0),
          cacheReadTokens: usage?.total_cached_tokens ?? 0,
          cacheWriteTokens: 0,
        },
      };

      if (interaction.status === "incomplete" || interaction.status === "requires_continuation") {
        return { ok: false, code: "truncated", retryable: true, meta };
      }
      if (interaction.status !== "completed") {
        return { ok: false, code: "unavailable", retryable: true, meta };
      }
      const text = interaction.output_text;
      if (!text) {
        // Completed with no text: typically a safety block.
        return { ok: false, code: "refusal", retryable: false, meta };
      }
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        return { ok: false, code: "invalid_output", retryable: true, meta };
      }
      const parsed = req.schema.safeParse(json);
      if (!parsed.success) return { ok: false, code: "invalid_output", retryable: true, meta };
      return { ok: true, data: parsed.data, meta };
    } catch (error) {
      return { ok: false, ...classifyGeminiError(error), meta: null };
    }
  }
}
