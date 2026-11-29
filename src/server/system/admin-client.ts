import "server-only";
import { createClient } from "@supabase/supabase-js";
import { serverEnv } from "@/lib/env";
import { supabaseConfig } from "@/lib/supabase/config";
import type { Database } from "@/lib/supabase/database.types";
import { timedFetch } from "@/lib/supabase/timed-fetch";

/**
 * SYSTEM WRITER — service-role client. Bypasses RLS, so:
 *
 * 1. Import it ONLY from src/server/** modules that write system-authored
 *    records (assistant/system messages, task state changes, task events).
 * 2. Call it ONLY after the user has been authenticated (DAL) and ownership
 *    of the record has been verified with the user's own RLS-scoped client.
 * 3. Never use it to READ data on a user's behalf.
 *
 * The database still enforces the task state machine via trigger, even for
 * this client.
 */
let client: ReturnType<typeof createClient<Database>> | null = null;

export function isSystemWriterConfigured(): boolean {
  return Boolean(supabaseConfig() && serverEnv().SUPABASE_SERVICE_ROLE_KEY);
}

export function systemWriter() {
  if (client) return client;
  const config = supabaseConfig();
  const key = serverEnv().SUPABASE_SERVICE_ROLE_KEY;
  if (!config || !key) throw new Error("System writer is not configured (SUPABASE_SERVICE_ROLE_KEY missing)");
  client = createClient<Database>(config.url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: timedFetch("system") ? { fetch: timedFetch("system") } : undefined,
  });
  return client;
}
