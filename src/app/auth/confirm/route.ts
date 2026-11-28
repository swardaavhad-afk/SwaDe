import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/domain/auth/schemas";
import { isAccountsAvailable } from "@/lib/integrations";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Token-hash email link handler (recommended for SSR).
 *
 * Unlike /auth/callback (PKCE code), this works when the email is opened in a
 * different browser or device than the one that requested it. Supabase email
 * templates should point here:
 *   {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/app
 */
const ALLOWED_TYPES: readonly EmailOtpType[] = ["signup", "email", "magiclink", "invite", "recovery", "email_change"];

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = safeNextPath(searchParams.get("next"), "/app");

  if (!isAccountsAvailable() || !tokenHash || !type || !ALLOWED_TYPES.includes(type)) {
    return NextResponse.redirect(new URL("/signin?error=link", origin));
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) return NextResponse.redirect(new URL("/signin?error=link", origin));
  return NextResponse.redirect(new URL(next, origin));
}
