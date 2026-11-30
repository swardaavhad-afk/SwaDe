import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Refreshes the Supabase session cookie on each request and does an
 * optimistic redirect for protected areas. This is NOT the authorisation
 * boundary: protected layouts re-check the user server-side (DAL) and RLS
 * protects the data.
 */
const PROTECTED_PREFIXES = ["/app", "/onboarding", "/ops", "/providers/join", "/providers/inbox"];

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
      },
    },
  });

  // getClaims() validates the JWT (and refreshes it when expired).
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);

  const path = request.nextUrl.pathname;
  if (!signedIn && PROTECTED_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))) {
    const signin = request.nextUrl.clone();
    signin.pathname = "/signin";
    signin.search = `?next=${encodeURIComponent(path)}`;
    return NextResponse.redirect(signin);
  }

  return response;
}

export const config = {
  // Skip static assets, metadata files and the native API (bearer tokens, no cookie session to refresh).
  matcher: ["/((?!_next/static|_next/image|icons/|favicon|icon.svg|apple-icon.png|manifest.webmanifest|robots.txt|sitemap.xml|api/v1/).*)"],
};
