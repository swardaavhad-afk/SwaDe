import { Inbox, Phone } from "lucide-react";
import { ChooseQuote } from "@/components/bookings/choose-quote";
import { Badge } from "@/components/ui/badge";
import { LocalTime } from "@/components/workspace/local-time";
import { collectionSummary, compareQuotes, latestDue, requestStatusLabel, type QuoteRecord } from "@/domain/quotes/quotes";
import type { QuotationRow, QuoteRequestRow } from "@/server/tasks/queries";

/**
 * Customer view of Phase 8: where each request stands (honest about who is
 * doing what), and the quotes side by side with the same fields for each.
 */

export function RequestStatusList({ requests }: { requests: QuoteRequestRow[] }) {
  if (requests.length === 0) return null;
  const due = latestDue(requests.map((r) => ({ status: r.status, expiresAt: r.expires_at })));
  return (
    <ul className="mt-2 space-y-1.5" aria-label="Requests sent">
      {requests.map((r) => {
        const label = requestStatusLabel({ status: r.status, channel: r.channel, sentAt: r.sent_at, expiresAt: r.expires_at });
        return (
          <li key={r.id} className="flex flex-wrap items-center gap-2 text-sm text-ink" data-testid="quote-request">
            {r.channel === "provider_inbox" ? (
              <Inbox className="size-3.5 text-ink-subtle" aria-label="SwaDe inbox" />
            ) : (
              <Phone className="size-3.5 text-ink-subtle" aria-label="Contacted by the SwaDe team" />
            )}
            <span className="font-medium">{r.provider_name}</span>
            <Badge tone={label.tone}>{label.text}</Badge>
            {r.status === "declined" && r.decline_reason ? (
              <span className="text-xs text-ink-subtle">&ldquo;{r.decline_reason}&rdquo;</span>
            ) : null}
          </li>
        );
      })}
      <li className="pt-1 text-xs text-ink-subtle">
        {due ? (
          <>
            Replies are due by <LocalTime iso={due} />.{" "}
          </>
        ) : null}
        Your name and phone number aren&apos;t shared.
      </li>
    </ul>
  );
}

function toRecord(q: QuotationRow): QuoteRecord {
  return {
    id: q.id,
    providerName: q.provider_name,
    priceType: q.price_type,
    amountMinor: q.amount_minor === null ? null : Number(q.amount_minor),
    visitChargeMinor: q.visit_charge_minor === null ? null : Number(q.visit_charge_minor),
    scope: q.scope,
    materials: q.materials,
    timing: q.timing,
    exclusions: q.exclusions,
    warranty: q.warranty,
    validUntil: q.valid_until,
    notes: q.notes,
    source: q.source,
    createdAt: q.created_at,
  };
}

export function QuoteComparison({
  requests,
  quotations,
  choose = null,
}: {
  requests: QuoteRequestRow[];
  quotations: QuotationRow[];
  /** When the customer can book: shows "Choose this quote" on quotes that haven't expired. */
  choose?: { taskId: string; defaultPhone: string } | null;
}) {
  const rows = compareQuotes(quotations.map(toRecord));
  const summary = collectionSummary(
    requests.map((r) => ({ status: r.status, channel: r.channel, sentAt: r.sent_at, expiresAt: r.expires_at })),
    quotations.length,
  );
  return (
    <div className="mt-2 space-y-3">
      <p className="text-sm text-ink-muted" data-testid="quote-summary">
        {summary}
      </p>
      {rows.length > 0 ? (
        <ul className="grid gap-3 sm:grid-cols-2" aria-label="Quotes">
          {rows.map((q) => (
            <li key={q.id} className="rounded-xl bg-paper p-4 ring-1 ring-line" data-testid="quote">
              <p className="font-medium text-ink">{q.provider}</p>
              <p className="mt-1 text-lg font-semibold text-ink">{q.price}</p>
              <p className="text-xs text-ink-subtle">{q.priceType}</p>
              <dl className="mt-3 space-y-1.5 text-sm">
                <Row label="Includes" value={q.included} />
                <Row label="Materials" value={q.materials} />
                <Row label="When" value={q.timing} />
                <Row label="Not included" value={q.exclusions} />
                <Row label="Warranty" value={q.warranty} />
                <Row label="Validity" value={q.validity} />
                {q.notes ? <Row label="Notes" value={q.notes} /> : null}
                <Row label="Source" value={q.source} small />
              </dl>
              {q.expired ? <Badge tone="neutral">This quote has expired</Badge> : null}
              {choose && !q.expired ? (
                <ChooseQuote taskId={choose.taskId} quotationId={q.id} providerName={q.provider} defaultPhone={choose.defaultPhone} />
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {rows.length > 0 ? (
        <p className="text-xs text-ink-subtle">
          Prices are what each provider stated. SwaDe hasn&apos;t verified these providers. Booking needs your approval, and you pay the
          provider directly.
        </p>
      ) : null}
    </div>
  );
}

function Row({ label, value, small }: { label: string; value: string; small?: boolean }) {
  return (
    <div className={small ? "text-xs text-ink-subtle" : undefined}>
      <dt className="inline font-medium text-ink">{label}: </dt>
      <dd className="inline text-ink-muted">{value}</dd>
    </div>
  );
}
