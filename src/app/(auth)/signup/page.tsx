import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountsUnavailable } from "@/components/auth/accounts-unavailable";
import { SignUpForm } from "@/components/auth/signup-form";
import { safeNextPath } from "@/domain/auth/schemas";
import { isAccountsAvailable } from "@/lib/integrations";

export const metadata: Metadata = { title: "Create account", robots: { index: false } };

export default function SignUpPage({ searchParams }: PageProps<"/signup">) {
  if (!isAccountsAvailable()) return <AccountsUnavailable />;
  return (
    <Suspense fallback={<div className="h-[32rem] animate-pulse rounded-[1.5rem] bg-surface-muted" />}>
      <SignUp searchParams={searchParams} />
    </Suspense>
  );
}

/** Reads the query on the server so the form arrives as working HTML. */
async function SignUp({ searchParams }: { searchParams: PageProps<"/signup">["searchParams"] }) {
  const params = await searchParams;
  return <SignUpForm next={safeNextPath(typeof params.next === "string" ? params.next : null, "/app")} />;
}
