import "server-only";
import type { Json } from "@/lib/supabase/database.types";
import { systemWriter } from "@/server/system/admin-client";
import { ApiError } from "./http";

/**
 * Run a mutating API call at most once per (user, client key). A retry with
 * the same key gets the first response back instead of repeating the action.
 * A call still in progress returns CONFLICT; a failed call releases the key so
 * the client can retry. Rows older than 24 h are cleared.
 */
const KEY = /^[A-Za-z0-9-]{8,64}$/;

export async function idempotent<T extends object>(
  userId: string,
  key: string | null | undefined,
  endpoint: string,
  fn: () => Promise<T>,
): Promise<{ result: T; replayed: boolean }> {
  if (!key || !KEY.test(key)) throw new ApiError("VALIDATION", "A request id (8–64 letters, digits or dashes) is required.");
  const admin = systemWriter();
  await admin.from("api_idempotency").delete().eq("user_id", userId).lt("created_at", new Date(Date.now() - 86_400_000).toISOString());
  const { error } = await admin.from("api_idempotency").insert({ user_id: userId, key, endpoint });
  if (error?.code === "PGRST205") throw new ApiError("UNAVAILABLE", "SwaDe's app service isn't fully set up yet.");
  if (error?.code === "23505") {
    const { data: prev } = await admin.from("api_idempotency").select("endpoint, status, response, created_at").eq("user_id", userId).eq("key", key).maybeSingle();
    if (prev && prev.endpoint !== endpoint) throw new ApiError("CONFLICT", "That request id was already used for something else.");
    if (prev?.status === "done" && prev.response) return { result: prev.response as T, replayed: true };
    throw new ApiError("CONFLICT", "That request is still being processed.", 3);
  }
  if (error) throw new ApiError("UNAVAILABLE", "Couldn't reach SwaDe. Please try again.");
  try {
    const result = await fn();
    await admin.from("api_idempotency").update({ status: "done", response: result as unknown as Json }).eq("user_id", userId).eq("key", key);
    return { result, replayed: false };
  } catch (e) {
    await admin.from("api_idempotency").delete().eq("user_id", userId).eq("key", key).eq("status", "pending");
    throw e;
  }
}
