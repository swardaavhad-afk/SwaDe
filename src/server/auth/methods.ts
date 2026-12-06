import "server-only";
import { supabaseConfig } from "@/lib/supabase/config";

/**
 * Which sign-in methods are switched on in the Supabase project (its public
 * settings endpoint), cached for a minute. The UI only offers mobile sign-in
 * when Supabase can actually send the SMS.
 */
let cached: { at: number; phone: boolean } | null = null;

export async function isPhoneSignInEnabled(): Promise<boolean> {
  if (cached && Date.now() - cached.at < 60_000) return cached.phone;
  const config = supabaseConfig();
  if (!config) return false;
  try {
    const res = await fetch(`${config.url}/auth/v1/settings`, {
      headers: { apikey: config.anonKey },
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
    const json = (await res.json()) as { external?: Record<string, boolean> };
    const phone = res.ok && json.external?.phone === true;
    cached = { at: Date.now(), phone };
    return phone;
  } catch {
    return cached?.phone ?? false;
  }
}
