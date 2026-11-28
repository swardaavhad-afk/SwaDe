"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "./database.types";
import { supabaseConfig } from "./config";

/** Browser client (anon key, RLS applies). Only for user-scoped reads/realtime. */
export function createSupabaseBrowserClient() {
  const config = supabaseConfig();
  if (!config) throw new Error("Supabase is not configured");
  return createBrowserClient<Database>(config.url, config.anonKey);
}
