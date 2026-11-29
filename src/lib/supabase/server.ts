import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import type { Database } from "./database.types";
import { supabaseConfig } from "./config";
import { timedFetch } from "./timed-fetch";

/**
 * Supabase client bound to the current user's session cookies.
 * Uses the anon key, so Row-Level Security always applies.
 * Must be called per request (never cache the client).
 */
export async function createSupabaseServerClient() {
  // Request-time only: supabase-js checks session expiry with Date.now(), which
  // Cache Components refuses during prerendering. connection() defers the caller
  // to request time (docs: "Random values and timestamps").
  await connection();
  const cookieStore = await cookies();
  const config = supabaseConfig();
  if (!config) throw new Error("Supabase is not configured");
  const fetchImpl = timedFetch("user");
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
