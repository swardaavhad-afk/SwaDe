import type { Metadata } from "next";
import { Suspense } from "react";
import { BookingJobCard } from "@/components/bookings/booking-job-card";
import { ContactedForm } from "@/components/quotes/contacted-form";
import { DeclineForm, QuoteForm } from "@/components/quotes/quote-form";
import { Badge } from "@/components/ui/badge";
import { Container } from "@/components/ui/container";
import { LocalTime } from "@/components/workspace/local-time";
import { requireStaff } from "@/server/auth/dal";
import { staffBookingQueue } from "@/server/bookings/ops";
import { dispatchQueue } from "@/server/quotes/ops";

export const metadata: Metadata = { title: "Dispatch", robots: { index: false } };

export default function DispatchPage() {
  return (
    <Container className="max-w-4xl space-y-6 py-10">
      <div>
        <h1 className="font-display text-4xl text-ink">Dispatch</h1>
        <p className="mt-2 max-w-2xl text-ink-muted">
          Quote requests customers approved. <strong>Queued</strong>: the provider doesn&apos;t use the SwaDe app, so call them, read out
          the brief, and record what they say. <strong>In inbox</strong>: the provider can reply themselves; call if they haven&apos;t
          replied. Only record what the provider actually told you.
        </p>
      </div>
      <Suspense fallback={<div className="h-32 animate-pulse rounded-2xl bg-surface-muted" />}>
        <Bookings />
      </Suspense>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-surface-muted" />}>
        <Queue />
      </Suspense>
    </Container>
  );
}

async function Bookings() {
  await requireStaff("/ops/dispatch");
  const items = await staffBookingQueue();
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="staff-bookings" className="space-y-3">
      <h2 id="staff-bookings" className="text-lg font-semibold text-ink">
        Bookings (providers without the app)
      </h2>
      <p className="text-sm text-ink-muted">
        Call the provider, confirm a visit time with them, and record exactly what they said. After confirmation, pass the
        customer&apos;s contact details to the provider for this booking only.
      </p>
      <ul className="space-y-4" aria-label="Bookings to handle">
        {items.map((x) => (
          <BookingJobCard
            key={x.booking.id}
            booking={x.booking}
            brief={x.brief}
            contact={x.contact}
            mode="staff"
            header={<p className="mb-2 text-sm text-ink-muted">Provider phone: {x.providerPhone ?? "No phone on record"}</p>}
          />
        ))}
      </ul>
    </section>
  );
}

async function Queue() {
  await requireStaff("/ops/dispatch");
  const items = await dispatchQueue();
  if (items.length === 0) return <p className="rounded-2xl bg-surface p-6 text-ink-muted ring-1 ring-line">Nothing waiting.</p>;
  return (
    <ul className="space-y-4" aria-label="Open quote requests">
      {items.map((r) => (
        <li key={r.id} className="rounded-[1.25rem] bg-surface p-5 ring-1 ring-line" data-testid="dispatch-item">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium text-ink">{r.providerName}</p>
            <Badge tone={r.status === "queued" ? "amber" : "neutral"}>
              {r.status === "queued"
                ? "Queued: call the provider"
                : r.channel === "provider_inbox"
                  ? "In their inbox"
                  : "Contacted, waiting"}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-ink-muted">
            {r.providerContact ? `${r.providerContact} · ` : ""}
            {r.providerPhone ?? "No phone on record"} · due <LocalTime iso={r.expiresAt} />
          </p>
          {r.contactNote ? <p className="mt-1 text-xs text-ink-subtle">Contact note: {r.contactNote}</p> : null}
          <pre className="mt-3 overflow-x-auto rounded-xl bg-paper p-3 font-sans text-sm leading-relaxed whitespace-pre-wrap text-ink ring-1 ring-line">
            {r.brief}
          </pre>
          <div className="mt-4 space-y-3">
            {r.status === "queued" ? <ContactedForm requestId={r.id} /> : null}
            <details className="rounded-xl bg-paper ring-1 ring-line">
              <summary className="cursor-pointer px-4 py-2 text-sm font-medium text-accent">Record their quote</summary>
              <div className="px-4 pb-4">
                <QuoteForm requestId={r.id} mode="staff" />
              </div>
            </details>
            <details className="rounded-xl bg-paper ring-1 ring-line">
              <summary className="cursor-pointer px-4 py-2 text-sm font-medium text-ink-muted">Record a decline</summary>
              <div className="px-4 pb-4">
                <DeclineForm requestId={r.id} mode="staff" />
              </div>
            </details>
          </div>
        </li>
      ))}
    </ul>
  );
}
