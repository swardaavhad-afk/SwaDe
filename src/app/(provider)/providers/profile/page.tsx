import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ProfileForm } from "@/components/providers/profile-form";
import { requireOnboardedUser } from "@/server/auth/dal";
import { listCategories } from "@/server/catalog/service";
import { loadOwnProfile } from "@/server/providers/portal";
import { activeAreas } from "@/server/providers/service";

export const metadata: Metadata = { title: "Your profile", robots: { index: false } };

export default function ProfilePage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link href="/providers" className="text-sm text-accent hover:underline">
          ← Your business
        </Link>
        <h1 className="mt-2 font-display text-4xl text-ink">Your profile</h1>
        <p className="mt-2 text-ink-muted">What customers see when they search: services, charges, hours and areas. Your phone number stays private.</p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-surface-muted" />}>
        <Body />
      </Suspense>
    </div>
  );
}

async function Body() {
  const { user } = await requireOnboardedUser("/providers/profile");
  const [own, areas, categories] = await Promise.all([loadOwnProfile(user.id), activeAreas(), listCategories({ activeOnly: true })]);
  if (!own) {
    return (
      <p className="rounded-2xl bg-surface p-6 text-ink-muted ring-1 ring-line">
        This account doesn&apos;t have a business on SwaDe yet.{" "}
        <Link href="/providers/join" className="font-medium text-accent hover:underline">
          List your business
        </Link>
        .
      </p>
    );
  }
  if (own.provider.listing_status === "rejected") {
    return <p className="rounded-2xl bg-surface p-6 text-ink-muted ring-1 ring-line">This registration wasn&apos;t accepted, so it can&apos;t be edited. Contact SwaDe.</p>;
  }
  const { provider: p, profile } = own;
  return (
    <div className="rounded-[1.25rem] bg-surface p-5 ring-1 ring-line sm:p-6">
      <ProfileForm
        defaults={{
          businessName: p.business_name,
          phone: p.phone,
          contactName: profile.contact_name,
          email: profile.email,
          description: profile.description,
          serviceDetails: profile.service_details,
          languages: profile.languages,
          yearsInBusiness: profile.years_in_business,
          workingHours: profile.working_hours,
          base: profile.base_location,
          serviceRadiusKm: profile.service_radius_km,
          acceptsScheduling: profile.accepts_scheduling,
          categories: profile.categories,
          subcategories: profile.subcategories,
          areaSlugs: profile.areaSlugs,
        }}
        areas={areas}
        categories={categories}
      />
    </div>
  );
}
