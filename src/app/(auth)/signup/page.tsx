import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountsUnavailable } from "@/components/auth/accounts-unavailable";
import { SignUpForm } from "@/components/auth/signup-form";
import { isAccountsAvailable } from "@/lib/integrations";

export const metadata: Metadata = { title: "Create account", robots: { index: false } };

export default function SignUpPage() {
  if (!isAccountsAvailable()) return <AccountsUnavailable />;
  return (
    <Suspense fallback={<div className="h-[32rem] animate-pulse rounded-[1.5rem] bg-surface-muted" />}>
      <SignUpForm />
    </Suspense>
  );
}
