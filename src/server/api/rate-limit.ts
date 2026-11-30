import "server-only";
import { ApiError } from "./http";

/**
 * Per-user sliding-window limits for the native API (in-memory per server
 * instance, like the AI circuit breakers; a shared store is needed when
 * scaling out). Business limits that already exist (e.g. 20 tasks/hour in
 * the database) still apply underneath.
 */
const windows = new Map<string, number[]>();

export function rateLimit(userId: string, bucket: string, max: number, windowMs: number) {
  const key = `${bucket}:${userId}`;
  const now = Date.now();
  const hits = (windows.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= max) {
    const retry = Math.ceil((windowMs - (now - hits[0]!)) / 1000);
    throw new ApiError("RATE_LIMITED", "Too many requests. Please wait a moment.", retry);
  }
  hits.push(now);
  windows.set(key, hits);
  if (windows.size > 10_000) windows.clear(); // bounded memory
}
