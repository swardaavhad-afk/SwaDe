import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AccountsUnavailable } from "@/components/auth/accounts-unavailable";
import { ProviderForm } from "@/components/providers/provider-form";
import { isAccountsAvailable } from "@/lib/integrations";
import { requireOnboardedUser } from "@/server/auth/dal";
import { listCategories } from "@/server/catalog/service";
import { activeAreas, getOwnRegistration } from "@/server/providers/service";

export const metadata: Metadata = {
  title: "List your business",
  robots: { index: false },
};

export default function JoinPage() {
  if (!isAccountsAvailable()) return <AccountsUnavailable />;
  return (
    <div className="rounded-[1.5rem] bg-surface p-6 ring-1 ring-line sm:p-8">
      <p className="text-sm font-medium text-accent">For service providers</p>
      <h1 className="mt-2 font-display text-4xl text-ink">List your business on SwaDe.</h1>
      <p className="mt-2 text-ink-muted">
        SwaDe works anywhere in India for everyday home services: plumbing, electrical, AC, appliances, carpentry, painting, cleaning,
        pest control, RO, CCTV, moving and gardening. Pin where you work from and how far you travel, and customers nearby can find you.
        Listing is free during the early phase. Customers see your business name, services and approximate distance, never your phone
        number.
      </p>
      <div className="mt-6">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-surface-muted" />}>
          <Join />
        </Suspense>
      </div>
    </div>
  );
}

async function Join() {
  const { user } = await requireOnboardedUser("/providers/join");
  const [existing, areas, categories] = await Promise.all([
    getOwnRegistration(user.id),
    activeAreas(),
    listCategories({ activeOnly: true }),
  ]);
  if (existing) redirect("/providers"); // registered: manage it from the dashboard
  if (areas.length === 0) return <p className="text-ink-muted">Registrations aren&apos;t open yet.</p>;
  return <ProviderForm mode="self" areas={areas} categories={categories} />;
}
