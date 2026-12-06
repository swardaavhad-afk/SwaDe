import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountsUnavailable } from "@/components/auth/accounts-unavailable";
import { SignInForm } from "@/components/auth/signin-form";
import { safeNextPath } from "@/domain/auth/schemas";
import { isAccountsAvailable } from "@/lib/integrations";
import { isPhoneSignInEnabled } from "@/server/auth/methods";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default function SignInPage({ searchParams }: PageProps<"/signin">) {
  if (!isAccountsAvailable()) return <AccountsUnavailable />;
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-[1.5rem] bg-surface-muted" />}>
      <SignIn searchParams={searchParams} />
    </Suspense>
  );
}

/** Reads the query on the server so the form arrives as working HTML. */
async function SignIn({ searchParams }: { searchParams: PageProps<"/signin">["searchParams"] }) {
  const params = await searchParams;
  const next = safeNextPath(typeof params.next === "string" ? params.next : null, "/app");
  const phoneEnabled = await isPhoneSignInEnabled();
  return <SignInForm next={next} linkError={params.error === "link"} phoneEnabled={phoneEnabled} />;
}
