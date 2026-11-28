import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountsUnavailable } from "@/components/auth/accounts-unavailable";
import { SignInForm } from "@/components/auth/signin-form";
import { isAccountsAvailable } from "@/lib/integrations";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default function SignInPage() {
  if (!isAccountsAvailable()) return <AccountsUnavailable />;
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-[1.5rem] bg-surface-muted" />}>
      <SignInForm />
    </Suspense>
  );
}
