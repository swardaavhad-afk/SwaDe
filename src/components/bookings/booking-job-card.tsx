import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { formatIst, isRequestExpired, priceLine } from "@/domain/bookings/bookings";
import type { BookingRow } from "@/server/tasks/queries";
import { ProviderBookingForm } from "./provider-booking-form";

/** Status wording for the provider side (provider inbox and SwaDe team queue). */
function providerLabel(b: BookingRow): { text: string; tone: "accent" | "amber" | "neutral" } {
  if (b.status === "requested") {
    return isRequestExpired({ status: b.status, expiresAt: b.expires_at })
      ? { text: "Expired: not confirmed in time", tone: "neutral" }
      : { text: "Booking request: confirm or decline", tone: "amber" };
  }
  if (b.status === "confirmed") return b.proposed_for ? { text: "Confirmed · new time proposed", tone: "amber" } : { text: "Confirmed", tone: "accent" };
  if (b.status === "in_progress") return { text: "In progress", tone: "accent" };
  if (b.status === "completed") return { text: "Completed (customer confirmed)", tone: "accent" };
  if (b.status === "declined") return { text: "Declined", tone: "neutral" };
  return { text: b.cancelled_by === "provider" ? "Cancelled by the provider" : b.cancelled_by === "system" ? "Closed: no reply in time" : "Cancelled by the customer", tone: "neutral" };
}

export function BookingJobCard({
  booking: b,
  brief,
  contact,
  mode,
  header,
  issues = [],
}: {
  /** Issues about this booking (provider view only), linked to their pages. */
  issues?: { id: string; summary: string; status: string }[];
  /** Extra line above the card body (e.g. the provider's phone for staff). */
  header?: ReactNode;
  booking: BookingRow;
  brief: string | null;
  contact: { name: string | null; phone: string | null; address: string | null } | null;
  mode: "provider" | "staff";
}) {
  const label = providerLabel(b);
  const open = b.status === "requested" && !isRequestExpired({ status: b.status, expiresAt: b.expires_at });
  const active = b.status === "confirmed" || b.status === "in_progress";
  return (
    <li className="rounded-[1.25rem] bg-surface p-5 ring-1 ring-line" data-testid="booking-job">
      {header}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium text-ink">{mode === "staff" ? b.provider_name : `Booking · ${b.provider_name}`}</p>
        <Badge tone={label.tone}>{label.text}</Badge>
      </div>
      <dl className="mt-3 space-y-1 text-sm">
        <div>
          <dt className="inline font-medium text-ink">Price {mode === "staff" ? "they" : "you"} quoted: </dt>
          <dd className="inline text-ink-muted">
            {priceLine({
              priceType: b.price_type,
              amountMinor: b.approved_amount_minor === null ? null : Number(b.approved_amount_minor),
              visitChargeMinor: b.visit_charge_minor === null ? null : Number(b.visit_charge_minor),
            })}
            . The customer pays {mode === "staff" ? "the provider" : "you"} directly.
          </dd>
        </div>
        {b.scheduled_for ? (
          <div>
            <dt className="inline font-medium text-ink">Visit: </dt>
            <dd className="inline text-ink-muted">{formatIst(b.scheduled_for)}</dd>
          </div>
        ) : b.preferred_time ? (
          <div>
            <dt className="inline font-medium text-ink">Customer&apos;s preferred time: </dt>
            <dd className="inline text-ink-muted">{b.preferred_time}</dd>
          </div>
        ) : null}
        {b.proposed_for ? (
          <div>
            <dt className="inline font-medium text-ink">New time proposed: </dt>
            <dd className="inline text-ink-muted">{formatIst(b.proposed_for)} (waiting for the customer)</dd>
          </div>
        ) : null}
        {open ? (
          <div>
            <dt className="inline font-medium text-ink">Answer by: </dt>
            <dd className="inline text-ink-muted">{formatIst(b.expires_at)}</dd>
          </div>
        ) : null}
      </dl>
      {brief ? (
        <pre className="mt-3 overflow-x-auto rounded-xl bg-paper p-3 font-sans text-sm leading-relaxed whitespace-pre-wrap text-ink ring-1 ring-line">
          {brief}
        </pre>
      ) : null}
      {active && contact ? (
        <div className="mt-3 rounded-xl bg-accent-soft p-3 text-sm text-accent-ink" data-testid="booking-contact">
          <p className="font-medium">Customer contact (for this booking only)</p>
          <p>{contact.name}</p>
          <p>{contact.phone}</p>
          <p>{contact.address}</p>
        </div>
      ) : open ? (
        <p className="mt-3 text-xs text-ink-subtle">The customer&apos;s name, phone number and address are shared once the booking is confirmed.</p>
      ) : null}
      {open || active ? (
        <div className="mt-4 flex flex-wrap items-start gap-2">
          {open ? (
            <>
              <ProviderBookingForm bookingId={b.id} op="confirm" mode={mode} primary />
              <ProviderBookingForm bookingId={b.id} op="decline" mode={mode} />
            </>
          ) : null}
          {b.status === "confirmed" ? <ProviderBookingForm bookingId={b.id} op="start" mode={mode} /> : null}
          {active && !b.provider_done_at ? <ProviderBookingForm bookingId={b.id} op="done" mode={mode} /> : null}
          {b.status === "confirmed" && !b.proposed_for ? <ProviderBookingForm bookingId={b.id} op="propose" mode={mode} /> : null}
          {b.status === "confirmed" ? <ProviderBookingForm bookingId={b.id} op="cancel" mode={mode} /> : null}
        </div>
      ) : null}
      {b.provider_done_at && active ? <p className="mt-2 text-xs text-ink-subtle">Marked done. Waiting for the customer to confirm.</p> : null}
      {mode === "provider" && b.status !== "requested" ? (
        <div className="mt-3 border-t border-line pt-3 text-sm">
          {issues.map((i) => (
            <a key={i.id} href={`/app/issues/${i.id}`} className="block text-accent hover:underline" data-testid="booking-issue">
              Issue: {i.summary} ({i.status.replace(/_/g, " ")})
            </a>
          ))}
          <a href={`/app/issues/new?as=provider&booking=${b.id}`} className="text-ink-muted hover:text-ink hover:underline">
            Report a problem with this booking
          </a>
        </div>
      ) : null}
    </li>
  );
}
