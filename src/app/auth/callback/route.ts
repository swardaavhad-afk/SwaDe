import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/domain/auth/schemas";
import { isAccountsAvailable } from "@/lib/integrations";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Landing point for email confirmation and magic links (PKCE flow).
 * Exchanges the one-time code for a session cookie, then redirects.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"), "/app");

  if (!isAccountsAvailable() || !code) {
    return NextResponse.redirect(new URL("/signin?error=link", origin));
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    // Expired, already used, or opened in a different browser than it was requested from.
    return NextResponse.redirect(new URL("/signin?error=link", origin));
  }
  return NextResponse.redirect(new URL(next, origin));
}
