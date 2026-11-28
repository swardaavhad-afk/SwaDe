import { z } from "zod";
import type { AiErrorCode } from "./provider";

/** Pure helpers for the Gemini adapter (no SDK, no server-only import) so they can be unit-tested. */

/** JSON Schema for the Gemini API from a zod schema (drops the `$schema` meta key). */
export function toGeminiSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { target: "draft-2020-12" }) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

/**
 * Map SDK errors by HTTP status (the SDK's error classes expose `status`) and
 * by error class name for transport errors. Never string-match messages.
 */
export function classifyGeminiError(error: unknown): { code: AiErrorCode; retryable: boolean } {
  const err = error as { status?: unknown; name?: unknown; constructor?: { name?: string } } | null;
  // Subclasses often inherit name "Error", so look at both the name and the class name.
  const name = `${String(err?.name ?? "")} ${String(err?.constructor?.name ?? "")}`;
  if (name.includes("Timeout") || name.includes("AbortError") || name.includes("ContinuationInterruptedError")) {
    return { code: "timeout", retryable: true };
  }
  const status = typeof err?.status === "number" ? err.status : undefined;
  if (status === 429) return { code: "rate_limited", retryable: true };
  if (status === 401 || status === 403) return { code: "auth", retryable: false };
  if (status === 400 || status === 404 || status === 422) return { code: "bad_request", retryable: false };
  if (status === 408) return { code: "timeout", retryable: true };
  if (status !== undefined && status >= 500) return { code: "unavailable", retryable: true };
  if (name.includes("Connection")) return { code: "unavailable", retryable: true };
  return { code: "unavailable", retryable: false };
}
