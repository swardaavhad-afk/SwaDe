import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { connection } from "next/server";
import type { Database } from "./database.types";
import { supabaseConfig } from "./config";
import { timedFetch } from "./timed-fetch";
import { currentApiIdentity } from "./api-context";

/**
 * Supabase client bound to the current user: their session cookies (web), or
 * inside a native API request their validated access token (see api-context).
 * Uses the anon key, so Row-Level Security always applies.
 * Must be called per request (never cache the client).
 */
export async function createSupabaseServerClient() {
  // Request-time only: supabase-js checks session expiry with Date.now(), which
  // Cache Components refuses during prerendering. connection() defers the caller
  // to request time (docs: "Random values and timestamps").
  await connection();
  const config = supabaseConfig();
  if (!config) throw new Error("Supabase is not configured");
  const fetchImpl = timedFetch("user");
  const api = currentApiIdentity();
  if (api) {
    // Native app: same anon key + RLS, identified by the token runWithApiUser() already validated.
    return createClient<Database>(config.url, config.anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { Authorization: `Bearer ${api.accessToken}` }, ...(fetchImpl ? { fetch: fetchImpl } : {}) },
    });
  }
  const cookieStore = await cookies();
  return createServerClient<Database>(config.url, config.anonKey, {
    ...(fetchImpl ? { global: { fetch: fetchImpl } } : {}),
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) cookieStore.set(name, value, options);
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // The proxy refreshes the session, so this is safe to ignore.
        }
      },
    },
  });
}
