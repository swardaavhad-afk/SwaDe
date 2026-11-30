import "server-only";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";

/**
 * Native API helpers: structured errors and responses. Error bodies never
 * include stack traces, SQL, tokens or user content.
 */

export type ApiErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_ONBOARDED"
  | "NOT_FOUND"
  | "VALIDATION"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "CONFIRMATION_REQUIRED"
  | "UNAVAILABLE"
  | "INTERNAL";

const STATUS: Record<ApiErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_ONBOARDED: 403,
  NOT_FOUND: 404,
  VALIDATION: 400,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  CONFIRMATION_REQUIRED: 428,
  UNAVAILABLE: 503,
  INTERNAL: 500,
};

export class ApiError extends Error {
  constructor(
    public code: ApiErrorCode,
    message: string,
    public retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

export function requestId(req: Request): string {
  const given = req.headers.get("x-request-id");
  return given && /^[A-Za-z0-9-]{8,64}$/.test(given) ? given : randomUUID();
}

export function ok(data: unknown, rid: string, status = 200) {
  return NextResponse.json(data, { status, headers: { "x-request-id": rid, "cache-control": "no-store" } });
}

export function fail(e: unknown, rid: string) {
  if (e instanceof ApiError) {
    const headers: Record<string, string> = { "x-request-id": rid, "cache-control": "no-store" };
    if (e.retryAfterSeconds) headers["retry-after"] = String(e.retryAfterSeconds);
    return NextResponse.json({ error: { code: e.code, message: e.message } }, { status: STATUS[e.code], headers });
  }
  console.error(`[api] ${rid} unhandled`, e instanceof Error ? e.message : "error");
  return NextResponse.json(
    { error: { code: "INTERNAL", message: "Something went wrong. Please try again." } },
    { status: 500, headers: { "x-request-id": rid, "cache-control": "no-store" } },
  );
}

/** Parse a JSON body with a size cap (voice turns are short). */
export async function readJson(req: Request, maxBytes = 16_384): Promise<unknown> {
  const text = await req.text();
  if (text.length > maxBytes) throw new ApiError("VALIDATION", "Request is too large.");
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError("VALIDATION", "Request body must be JSON.");
  }
}
