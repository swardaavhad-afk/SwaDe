import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Request-scoped identity for the native API (src/app/api/v1). Set ONLY by
 * runWithApiUser() after the bearer token was validated with Supabase Auth.
 * While set, createSupabaseServerClient() acts as that user (anon key + the
 * user's access token, so RLS applies exactly as for a signed-in web user).
 * Outside API handlers it's never set, and the cookie session is used.
 */
export interface ApiIdentity {
  accessToken: string;
  userId: string;
}

const storage = new AsyncLocalStorage<ApiIdentity>();

export function runWithApiIdentity<T>(identity: ApiIdentity, fn: () => Promise<T>): Promise<T> {
  return storage.run(identity, fn);
}

export function currentApiIdentity(): ApiIdentity | undefined {
  return storage.getStore();
}
