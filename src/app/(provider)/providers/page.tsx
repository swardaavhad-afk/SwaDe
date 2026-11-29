import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AvailabilityControls } from "@/components/providers/availability-controls";
import { OwnListingControls } from "@/components/providers/own-listing-controls";
import { Badge } from "@/components/ui/badge";
import { LocalTime } from "@/components/workspace/local-time";
import { formatIst } from "@/domain/bookings/bookings";
import { reviewOutstanding } from "@/domain/providers/portal";
import { requireOnboardedUser } from "@/server/auth/dal";
import { loadOwnProfile, providerDashboard } from "@/server/providers/portal";

export const metadata: Metadata = { title: "Your business", robots: { index: false } };

const STATUS = {
  pending: { tone: "amber" as const, label: "Under review", text: "The SwaDe team is reviewing your details before your business can appear in searches." },
  listed: { tone: "accent" as const, label: "Listed", text: "Your business can appear in searches for your services and areas." },
  unlisted: { tone: "neutral" as const, label: "Not listed", text: "Your business isn't shown in new searches." },
  rejected: { tone: "neutral" as const, label: "Not accepted", text: "SwaDe couldn't accept this registration. Contact SwaDe if you think this is a mistake." },
};

export default function ProviderHome() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <p className="text-sm font-medium text-accent">For service providers</p>
        <h1 className="mt-1 font-display text-4xl text-ink">Your business</h1>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-surface-muted" />}>
        <Dashboard />
      </Suspense>
    </div>
  );
}

async function Dashboard() {
  const { user } = await requireOnboardedUser("/providers");
  const own = await loadOwnProfile(user.id);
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
  const { provider: p, canResume } = own;
  const s = STATUS[p.listing_status];
  const stats = await providerDashboard(p.id);
  const pausedByMe = p.listing_status === "unlisted" && canResume;
  const reviewPending = reviewOutstanding(own.events);
  return (
    <div className="space-y-6">
      <section className="rounded-[1.25rem] bg-surface p-5 ring-1 ring-line sm:p-6" aria-labelledby="listing-title">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="listing-title" className="text-lg font-semibold text-ink">
            {p.business_name}
          </h2>
          <Badge tone={s.tone} data-testid="listing-status">
            {pausedByMe ? "Paused by you" : s.label}
          </Badge>
          <Badge tone="neutral">Not verified yet</Badge>
        </div>
        <p className="mt-2 text-sm text-ink-muted">{pausedByMe ? "You paused your listing. Resume when you're ready for new requests." : s.text}</p>
        <p className="mt-1 text-xs text-ink-subtle">
          Verification checks haven&apos;t launched yet, so every business shows as not verified. Registered <LocalTime iso={p.created_at} mode="date" />.
          {reviewPending ? " Recent changes to your services or areas are with the SwaDe team for review." : ""}
        </p>
        <div className="mt-4 flex flex-wrap gap-4">
          <Link href="/providers/profile" className="text-sm font-medium text-accent hover:underline">
            Edit your profile
          </Link>
          <Link href="/providers/inbox" className="text-sm font-medium text-accent hover:underline">
            Open your inbox
          </Link>
        </div>
        {p.listing_status === "listed" ? (
          <div className="mt-5 grid gap-5 border-t border-line pt-5 sm:grid-cols-2">
            <div>
              <p className="mb-2 text-sm font-semibold text-ink">Available now</p>
              <AvailabilityControls mode="provider" availableUntil={p.available_until} />
            </div>
            <OwnListingControls mode="pause" />
          </div>
        ) : pausedByMe ? (
          <div className="mt-5 border-t border-line pt-5">
            <OwnListingControls mode="resume" />
          </div>
        ) : null}
      </section>

      <section aria-label="Your work" className="grid grid-cols-2 gap-3" data-testid="provider-stats">
        <Stat label="Quote requests to answer" value={stats.quoteRequestsToAnswer} href="/providers/inbox" />
        <Stat label="Booking requests to answer" value={stats.bookingRequestsToAnswer} href="/providers/inbox" />
        <Stat label="Active jobs" value={stats.activeJobs} href="/providers/inbox" detail={stats.nextVisit ? `Next visit: ${formatIst(stats.nextVisit)}` : undefined} />
        <Stat label="Open issues" value={stats.openIssues} href="/providers/inbox" />
      </section>
      <p className="text-xs text-ink-subtle">Counts come from your real requests, bookings and issues. SwaDe doesn&apos;t show ratings until verified reviews launch.</p>
    </div>
  );
}

function Stat({ label, value, href, detail }: { label: string; value: number; href: string; detail?: string }) {
  return (
    <Link href={href} className="rounded-xl bg-surface p-4 ring-1 ring-line hover:bg-surface-muted">
      <p className="text-2xl font-semibold text-ink">{value}</p>
      <p className="text-sm text-ink-muted">{label}</p>
      {detail ? <p className="mt-1 text-xs text-ink-subtle">{detail}</p> : null}
    </Link>
  );
}
