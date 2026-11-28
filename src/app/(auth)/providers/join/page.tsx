import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountsUnavailable } from "@/components/auth/accounts-unavailable";
import { AvailabilityControls } from "@/components/providers/availability-controls";
import { ProviderForm } from "@/components/providers/provider-form";
import { Badge } from "@/components/ui/badge";
import { isAccountsAvailable } from "@/lib/integrations";
import { requireOnboardedUser } from "@/server/auth/dal";
import { listCategories } from "@/server/catalog/service";
import { activeAreas, getOwnRegistration } from "@/server/providers/service";

export const metadata: Metadata = {
  title: "List your business",
  robots: { index: false },
};

const STATUS_COPY = {
  pending: {
    tone: "amber" as const,
    label: "Under review",
    text: "Thanks! The SwaDe team will review your details before your business can appear in searches.",
  },
  listed: {
    tone: "accent" as const,
    label: "Listed",
    text: "Your business can appear in SwaDe searches for the services and areas you chose. It's shown as not verified until SwaDe's verification checks launch.",
  },
  unlisted: {
    tone: "neutral" as const,
    label: "Not listed",
    text: "Your business isn't currently shown in searches. Contact SwaDe if you think this is a mistake.",
  },
  rejected: {
    tone: "neutral" as const,
    label: "Not accepted",
    text: "SwaDe couldn't accept this registration.",
  },
};

export default function JoinPage() {
  if (!isAccountsAvailable()) return <AccountsUnavailable />;
  return (
    <div className="rounded-[1.5rem] bg-surface p-6 ring-1 ring-line sm:p-8">
      <p className="text-sm font-medium text-accent">For service providers</p>
      <h1 className="mt-2 font-display text-4xl text-ink">List your business on SwaDe.</h1>
      <p className="mt-2 text-ink-muted">
        SwaDe&apos;s pilot is starting in Amrutdham, Nashik, for everyday home services: plumbing, electrical, AC, appliances, carpentry,
        painting, cleaning, pest control, RO, CCTV, moving and gardening. Listing is free during the pilot. Customers see your business
        name, services and areas, never your phone number.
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
  if (existing) {
    const s = STATUS_COPY[existing.listing_status];
    return (
      <div className="space-y-3" role="status">
        <p className="font-medium text-ink">{existing.business_name}</p>
        <Badge tone={s.tone}>{s.label}</Badge>
        <p className="text-sm leading-relaxed text-ink-muted">{s.text}</p>
        {existing.listing_status === "listed" ? (
          <div className="mt-4 rounded-2xl bg-paper p-4 ring-1 ring-line">
            <p className="mb-2 text-sm font-semibold text-ink">Available now</p>
            <AvailabilityControls mode="provider" availableUntil={existing.available_until} />
          </div>
        ) : null}
        {existing.listing_status === "listed" ? (
          <a href="/providers/inbox" className="inline-block text-sm font-medium text-accent hover:underline">
            Open your quote requests inbox
          </a>
        ) : null}
      </div>
    );
  }
  if (areas.length === 0) return <p className="text-ink-muted">Registrations aren&apos;t open yet.</p>;
  return <ProviderForm mode="self" areas={areas} categories={categories} />;
}
