import { Badge } from "@/components/ui/badge";
import { customerBookingLabel, formatIst, isRequestExpired, priceLine } from "@/domain/bookings/bookings";
import { formatInr } from "@/domain/quotes/quotes";
import type { BookingRow } from "@/server/tasks/queries";
import { CustomerBookingForm } from "./customer-booking-form";

/**
 * The customer's view of their booking: honest status, the time the provider
 * confirmed, any new time they propose, and the customer's own controls.
 */
export function BookingPanel({ booking, earlier }: { booking: BookingRow; earlier: BookingRow[] }) {
  const label = customerBookingLabel({ status: booking.status, channel: booking.channel, expiresAt: booking.expires_at, cancelledBy: booking.cancelled_by });
  const price = priceLine({
    priceType: booking.price_type,
    amountMinor: booking.approved_amount_minor === null ? null : Number(booking.approved_amount_minor),
    visitChargeMinor: booking.visit_charge_minor === null ? null : Number(booking.visit_charge_minor),
  });
  const active = booking.status === "confirmed" || booking.status === "in_progress";
  const waiting = booking.status === "requested" && !isRequestExpired({ status: booking.status, expiresAt: booking.expires_at });
  return (
    <div className="mt-2 space-y-3 rounded-xl bg-paper p-4 ring-1 ring-line" data-testid="booking">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-medium text-ink">{booking.provider_name}</p>
        <Badge tone={label.tone}>{label.text}</Badge>
      </div>
      <dl className="space-y-1 text-sm">
        <div>
          <dt className="inline font-medium text-ink">Price you approved: </dt>
          <dd className="inline text-ink-muted">{price}</dd>
        </div>
        {booking.scheduled_for ? (
          <div>
            <dt className="inline font-medium text-ink">Visit: </dt>
            <dd className="inline text-ink-muted" data-testid="booking-time">
              {formatIst(booking.scheduled_for)}
            </dd>
          </div>
        ) : booking.preferred_time ? (
          <div>
            <dt className="inline font-medium text-ink">Your preferred time: </dt>
            <dd className="inline text-ink-muted">{booking.preferred_time}</dd>
          </div>
        ) : null}
        {booking.provider_note ? (
          <div>
            <dt className="inline font-medium text-ink">Provider&apos;s note: </dt>
            <dd className="inline text-ink-muted">&ldquo;{booking.provider_note}&rdquo;</dd>
          </div>
        ) : null}
        {booking.decline_reason ? (
          <div>
            <dt className="inline font-medium text-ink">Reason: </dt>
            <dd className="inline text-ink-muted">&ldquo;{booking.decline_reason}&rdquo;</dd>
          </div>
        ) : null}
        {booking.provider_done_at ? (
          <div>
            <dt className="inline font-medium text-ink">Provider says the work is done</dt>
            <dd className="inline text-ink-muted">
              {booking.final_amount_minor !== null ? `: final price ${formatInr(Number(booking.final_amount_minor))} (stated by the provider)` : "."}
            </dd>
          </div>
        ) : null}
      </dl>
      <p className="text-xs text-ink-subtle">
        {waiting
          ? "Your contact details haven't been shared yet. They go to the provider only if they confirm."
          : active
            ? "Your name, phone number and address are shared with this provider for this booking. You pay them directly; SwaDe doesn't take payment."
            : booking.status === "completed"
              ? "Your contact details were removed from this booking when the task closed."
              : "Nothing is booked. Your contact details weren't shared, or are no longer available to the provider."}
      </p>
      {booking.status === "confirmed" && booking.proposed_for ? (
        <div className="rounded-lg bg-amber-soft/60 p-3 ring-1 ring-line" data-testid="booking-proposal">
          <p className="text-sm text-ink">
            {booking.provider_name} asks to move the visit to <strong>{formatIst(booking.proposed_for)}</strong>
            {booking.proposed_note ? `: “${booking.proposed_note}”` : "."}
          </p>
          <CustomerBookingForm bookingId={booking.id} mode="proposal" />
        </div>
      ) : null}
      {active || booking.status === "requested" ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {active ? <CustomerBookingForm bookingId={booking.id} mode="complete" /> : null}
          {booking.status === "requested" || booking.status === "confirmed" ? <CustomerBookingForm bookingId={booking.id} mode="cancel" /> : null}
        </div>
      ) : null}
      {earlier.length > 0 ? (
        <details className="text-xs text-ink-subtle">
          <summary className="cursor-pointer">Earlier booking requests ({earlier.length})</summary>
          <ul className="mt-1 space-y-0.5">
            {earlier.map((b) => (
              <li key={b.id}>
                {b.provider_name}: {customerBookingLabel({ status: b.status, channel: b.channel, expiresAt: b.expires_at, cancelledBy: b.cancelled_by }).text}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
