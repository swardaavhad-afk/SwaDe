import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BookingJobCard } from "@/components/bookings/booking-job-card";
import { DeclineForm, QuoteForm } from "@/components/quotes/quote-form";
import { Badge } from "@/components/ui/badge";
import { LocalTime } from "@/components/workspace/local-time";
import { formatInr, isExpired, PRICE_TYPE_LABELS } from "@/domain/quotes/quotes";
import { requireOnboardedUser } from "@/server/auth/dal";
import { loadProviderBookings } from "@/server/bookings/inbox";
import { issuesForBookings } from "@/server/issues/queries";
import { loadInbox } from "@/server/quotes/inbox";

export const metadata: Metadata = { title: "Inbox", robots: { index: false } };

export default function InboxPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <p className="text-sm font-medium text-accent">For service providers</p>
        <h1 className="mt-1 font-display text-4xl text-ink">Inbox</h1>
        <p className="mt-2 text-ink-muted">
          Customers who picked your business send their request through SwaDe. Reply with a quote or decline, and confirm bookings with a
          visit time. You see the customer&apos;s name, number and address only after you confirm a booking. Check back here: SwaDe
          doesn&apos;t send notifications yet.
        </p>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-surface-muted" />}>
        <Inbox />
      </Suspense>
    </div>
  );
}

async function Inbox() {
  await requireOnboardedUser("/providers/inbox");
  const { providerIds, requests, quotes } = await loadInbox();
  if (providerIds.length === 0) {
    return (
      <p className="rounded-2xl bg-surface p-6 text-ink-muted ring-1 ring-line">
        This account doesn&apos;t have a business on SwaDe.{" "}
        <Link href="/providers/join" className="font-medium text-accent hover:underline">
          List your business
        </Link>
        .
      </p>
    );
  }
  const bookings = await loadProviderBookings(providerIds);
  const issues = await issuesForBookings(bookings.map((x) => x.booking.id));
  if (requests.length === 0 && bookings.length === 0) {
    return <p className="rounded-2xl bg-surface p-6 text-ink-muted ring-1 ring-line">No requests yet.</p>;
  }
  const quoteFor = new Map(quotes.map((q) => [q.request_id, q]));
  return (
    <div className="space-y-8">
      {bookings.length > 0 ? (
        <section aria-labelledby="bookings-title" className="space-y-3">
          <h2 id="bookings-title" className="text-lg font-semibold text-ink">
            Bookings
          </h2>
          <ul className="space-y-4" aria-label="Bookings">
            {bookings.map((x) => (
              <BookingJobCard key={x.booking.id} booking={x.booking} brief={x.brief} contact={x.contact} mode="provider" issues={issues.filter((i) => i.booking_id === x.booking.id)} />
            ))}
          </ul>
        </section>
      ) : null}
      {requests.length > 0 ? (
        <section aria-labelledby="requests-title" className="space-y-3">
          <h2 id="requests-title" className="text-lg font-semibold text-ink">
            Quote requests
          </h2>
    <ul className="space-y-4" aria-label="Quote requests">
      {requests.map((r) => {
        const expired = isExpired({ status: r.status, expiresAt: r.expires_at });
        const open = r.status === "sent" && !expired;
        const q = quoteFor.get(r.id);
        return (
          <li key={r.id} className="rounded-[1.25rem] bg-surface p-5 ring-1 ring-line" data-testid="inbox-request">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-ink-subtle">
                Received <LocalTime iso={r.sent_at ?? r.created_at} />
              </p>
              <Badge tone={open ? "amber" : r.status === "quoted" ? "accent" : "neutral"}>
                {open
                  ? "Waiting for your reply"
                  : r.status === "quoted"
                    ? "Quote sent"
                    : r.status === "declined"
                      ? "Declined"
                      : r.status === "cancelled"
                        ? "Cancelled by the customer"
                        : "Expired"}
              </Badge>
            </div>
            <pre className="mt-3 overflow-x-auto rounded-xl bg-paper p-3 font-sans text-sm leading-relaxed whitespace-pre-wrap text-ink ring-1 ring-line">
              {r.brief}
            </pre>
            {open ? (
              <>
                <p className="mt-2 text-xs text-ink-subtle">
                  Reply by <LocalTime iso={r.expires_at} />.
                </p>
                <div className="mt-4 space-y-4">
                  <QuoteForm requestId={r.id} mode="provider" />
                  <details className="rounded-xl bg-paper ring-1 ring-line">
                    <summary className="cursor-pointer px-4 py-2 text-sm font-medium text-ink-muted">Can&apos;t take this job?</summary>
                    <div className="px-4 pb-4">
                      <DeclineForm requestId={r.id} mode="provider" />
                    </div>
                  </details>
                </div>
              </>
            ) : null}
            {q ? (
              <p className="mt-3 text-sm text-ink">
                Your quote:{" "}
                <span className="font-medium">
                  {q.amount_minor !== null ? formatInr(Number(q.amount_minor)) : "Price after inspection"}
                </span>{" "}
                ({PRICE_TYPE_LABELS[q.price_type]}). {q.scope}
              </p>
            ) : null}
            {r.status === "declined" && r.decline_reason ? (
              <p className="mt-3 text-sm text-ink-muted">You said: {r.decline_reason}</p>
            ) : null}
          </li>
        );
      })}
    </ul>
        </section>
      ) : null}
    </div>
  );
}
