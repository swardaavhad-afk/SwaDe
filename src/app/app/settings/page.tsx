import type { Metadata } from "next";
import { Suspense } from "react";
import { ProfileForm } from "@/components/auth/profile-form";
import { FormAlert } from "@/components/ui/field";
import { Container } from "@/components/ui/container";
import { getPreferences, requireOnboardedUser } from "@/server/auth/dal";

export const metadata: Metadata = { title: "Settings", robots: { index: false } };

export default function SettingsPage({ searchParams }: PageProps<"/app/settings">) {
  return (
    <Container className="max-w-xl py-10 sm:py-14">
      <h1 className="font-display text-5xl text-ink">Settings</h1>
      <p className="mt-2 text-ink-muted">Your profile and where you usually need help.</p>
      <div className="mt-8 rounded-[1.5rem] bg-surface p-6 ring-1 ring-line sm:p-8">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-surface-muted" />}>
          <Settings searchParams={searchParams} />
        </Suspense>
      </div>
    </Container>
  );
}

async function Settings({ searchParams }: { searchParams: PageProps<"/app/settings">["searchParams"] }) {
  const params = await searchParams;
  const { user, profile } = await requireOnboardedUser("/app/settings");
  const prefs = await getPreferences(user.id);
  return (
    <div className="space-y-5">
      {params.saved === "1" ? <FormAlert tone="accent">Saved.</FormAlert> : null}
      <p className="text-sm text-ink-subtle">Signed in as {user.email}</p>
      <ProfileForm
        next="/app/settings?saved=1"
        submitLabel="Save changes"
        defaults={{
          fullName: profile.full_name ?? "",
          phone: profile.phone ?? "",
          preferredLanguage: profile.preferred_language,
          locationLabel: prefs?.location_label ?? "",
          city: prefs?.city ?? "",
          latitude: prefs?.latitude ?? null,
          longitude: prefs?.longitude ?? null,
        }}
      />
    </div>
  );
}
