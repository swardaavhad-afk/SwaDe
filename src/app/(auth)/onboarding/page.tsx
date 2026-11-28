import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AccountsUnavailable } from "@/components/auth/accounts-unavailable";
import { ProfileForm } from "@/components/auth/profile-form";
import { safeNextPath } from "@/domain/auth/schemas";
import { isAccountsAvailable } from "@/lib/integrations";
import { getPreferences, getProfile, requireUser } from "@/server/auth/dal";

export const metadata: Metadata = { title: "Welcome", robots: { index: false } };

export default function OnboardingPage({ searchParams }: PageProps<"/onboarding">) {
  if (!isAccountsAvailable()) return <AccountsUnavailable />;
  return (
    <div className="rounded-[1.5rem] bg-surface p-6 ring-1 ring-line sm:p-8">
      <p className="text-sm font-medium text-accent">Welcome to SwaDe</p>
      <h1 className="mt-2 font-display text-4xl text-ink">A few details, then you&apos;re in.</h1>
      <p className="mt-2 text-ink-muted">Only your name is required. Everything else can be added later.</p>
      <div className="mt-6">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-surface-muted" />}>
          <Onboarding searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}

async function Onboarding({ searchParams }: { searchParams: PageProps<"/onboarding">["searchParams"] }) {
  const params = await searchParams;
  const next = safeNextPath(typeof params.next === "string" ? params.next : null, "/app");
  const user = await requireUser("/onboarding");
  const [profile, prefs] = await Promise.all([getProfile(user.id), getPreferences(user.id)]);
  if (profile?.onboarded_at) redirect(next);

  return (
    <ProfileForm
      next={next}
      submitLabel="Continue"
      defaults={{
        fullName: profile?.full_name ?? "",
        phone: profile?.phone ?? "",
        preferredLanguage: profile?.preferred_language ?? "en",
        locationLabel: prefs?.location_label ?? "",
        city: prefs?.city ?? "",
        latitude: prefs?.latitude ?? null,
        longitude: prefs?.longitude ?? null,
      }}
    />
  );
}
