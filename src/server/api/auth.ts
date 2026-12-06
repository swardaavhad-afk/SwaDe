import "server-only";
import { createClient } from "@supabase/supabase-js";
import { runWithApiIdentity } from "@/lib/supabase/api-context";
import { supabaseConfig } from "@/lib/supabase/config";
import type { Database } from "@/lib/supabase/database.types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ApiError } from "./http";

/**
 * Native API authentication. The app signs in with Supabase Auth (public anon
 * key) and sends the user's access token as a bearer token. Here it is
 * validated with Supabase Auth (signature, expiry, revocation), then the
 * request runs with that identity: every existing service's RLS-scoped
 * queries act as this user. No service key is involved on the client side.
 */
export interface ApiUser {
  id: string;
  role: "customer" | "provider" | "operator" | "admin";
  fullName: string | null;
  onboarded: boolean;
  /** The mobile number verified with Supabase Auth (E.164), or null. */
  verifiedPhone: string | null;
}

/** 4xx from Supabase Auth = the token is invalid/expired/revoked. Status 0 or 5xx = we couldn't check. */
function isAuthRejection(error: { status?: number; name?: string }): boolean {
  if (error.name === "AuthRetryableFetchError") return false;
  return typeof error.status === "number" && error.status >= 400 && error.status < 500;
}

export async function withApiUser<T>(
  req: Request,
  fn: (user: ApiUser) => Promise<T>,
  /** Account setup itself (and /me) must work before onboarding is finished. */
  opts: { allowNotOnboarded?: boolean } = {},
): Promise<T> {
  const header = req.headers.get("authorization") ?? "";
  const match = /^Bearer ([A-Za-z0-9._-]{20,4096})$/.exec(header);
  if (!match) throw new ApiError("UNAUTHENTICATED", "Sign in to continue.");
  const token = match[1]!;
  const config = supabaseConfig();
  if (!config) throw new ApiError("UNAVAILABLE", "SwaDe isn't configured.");
  const auth = createClient<Database>(config.url, config.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  let userId: string | null = null;
  let verifiedPhone: string | null = null;
  // supabase-js returns (not throws) network failures; only a real auth rejection means "signed out".
  for (let attempt = 0; attempt < 2 && !userId; attempt++) {
    let rejected = false;
    try {
      const { data, error } = await auth.auth.getUser(token);
      if (data.user && !error) {
        userId = data.user.id;
        verifiedPhone = data.user.phone && data.user.phone_confirmed_at ? `+${data.user.phone.replace(/^\+/, "")}` : null;
      }
      else if (error && isAuthRejection(error)) rejected = true;
    } catch {
      /* network: retry once, then UNAVAILABLE */
    }
    if (rejected) throw new ApiError("UNAUTHENTICATED", "Your session has expired. Sign in again.");
  }
  if (!userId) {
    console.error("[api] auth check unavailable");
    throw new ApiError("UNAVAILABLE", "Couldn't reach SwaDe's sign-in service. Please try again.", 3);
  }
  const uid = userId;
  return runWithApiIdentity({ accessToken: token, userId: uid }, async () => {
    const supabase = await createSupabaseServerClient(); // as this user (RLS)
    const { data: profile } = await supabase.from("profiles").select("role, full_name, onboarded_at").eq("id", uid).maybeSingle();
    if (!profile) throw new ApiError("FORBIDDEN", "This account can't use the app.");
    if (!profile.onboarded_at && !opts.allowNotOnboarded) throw new ApiError("NOT_ONBOARDED", "Finish setting up your account first.");
    return fn({ id: uid, role: profile.role, fullName: profile.full_name, onboarded: Boolean(profile.onboarded_at), verifiedPhone });
  });
}
