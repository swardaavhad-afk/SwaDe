import "server-only";
import { ApiError } from "./http";

/**
 * Helpers for the SwaDe Partner API. Partner endpoints are thin: they authorise
 * (the signed-in user owns the business / request / booking, checked under RLS)
 * and then call the SAME services as the website's provider portal, so both
 * apps share one booking record, one set of rules and one notification path.
 */

/** The website's provider schemas read form strings; the app sends JSON. Convert safely. */
export function asFormStrings(body: unknown, keys: readonly string[]): Record<string, string | undefined> {
  const raw = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const out: Record<string, string | undefined> = {};
  for (const k of keys) {
    const v = raw[k];
    out[k] = typeof v === "string" ? v : typeof v === "number" && Number.isFinite(v) ? String(v) : undefined;
  }
  return out;
}

export function opOf(body: unknown, allowed: readonly string[]): string {
  const op = body && typeof body === "object" ? (body as Record<string, unknown>).op : undefined;
  if (typeof op !== "string" || !allowed.includes(op)) throw new ApiError("VALIDATION", "Unknown action.");
  return op;
}

export function serviceResult(r: { ok: true } | { ok: false; message: string }, done: string) {
  if (!r.ok) throw new ApiError("CONFLICT", r.message);
  return { ok: true, message: done };
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
