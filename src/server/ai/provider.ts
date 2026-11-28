import "server-only";
import type { z } from "zod";
import type { ChatTurn } from "@/domain/ai/context";
import type { TokenUsage } from "@/domain/ai/pricing";

/**
 * Provider-independent AI interface. The task engine depends only on this;
 * vendor adapters live beside it (anthropic.ts). Adding a vendor means one
 * new adapter, no engine changes.
 */

export type ModelTier = "fast" | "smart";

export interface StructuredRequest<T> {
  tier: ModelTier;
  /** Stable instructions: kept byte-identical across calls so they cache. */
  system: string;
  turns: ChatTurn[];
  schema: z.ZodType<T>;
  maxOutputTokens: number;
}

export type AiErrorCode =
  | "refusal"
  | "invalid_output"
  | "truncated"
  | "rate_limited"
  | "auth"
  | "bad_request"
  | "unavailable"
  | "timeout";

export interface AiCallMeta {
  provider: string;
  model: string;
  tier: ModelTier;
  usage: TokenUsage;
  latencyMs: number;
  /** "free" calls cost nothing (e.g. Gemini free tier); "paid" are estimated from the price table. */
  billing: "free" | "paid";
}

export type StructuredResult<T> =
  | { ok: true; data: T; meta: AiCallMeta }
  | { ok: false; code: AiErrorCode; retryable: boolean; meta: AiCallMeta | null };

export interface AiProvider {
  readonly name: string;
  /** Whether content sent may be used by the vendor to improve its products (affects what we send and docs). */
  readonly unpaidTier: boolean;
  modelFor(tier: ModelTier): string;
  generateStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>>;
}
