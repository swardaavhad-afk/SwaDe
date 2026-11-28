import { BadgeCheck, Info, MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { NearbyResults } from "@/components/geo/nearby-results";
import { availabilityLabel, withLiveAvailability, type LatLng, type LiveAvailability, type NearbyEntry } from "@/domain/geo/nearby";
import type { ComparisonRow } from "@/domain/providers/matching";

/**
 * Renders the results of the directory search and comparison steps. Only real
 * listed providers, with the source of the information and honest unknowns.
 * No contact details are shown: sharing them needs approval in a later phase.
 */

function obj(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

export function SearchResult({
  result,
  taskId,
  canWiden = false,
  live,
}: {
  result: unknown;
  taskId?: string;
  canWiden?: boolean;
  live?: LiveAvailability | null;
}) {
  const r = obj(result);
  if (!r) return null;
  const note = typeof r.note === "string" ? r.note : null;
  const matches = Array.isArray(r.matches) ? r.matches : [];
  const noteEl = note ? (
    <p className="flex items-start gap-1.5 text-sm text-ink-muted">
      <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {note}
    </p>
  ) : null;
  if (r.mode === "nearby") {
    const searched = obj(r.searched);
    const point = obj(r.point);
    return (
      <div className="mt-2 space-y-2">
        {noteEl}
        <NearbyResults
          matches={matches as NearbyEntry[]}
          point={point && typeof point.lat === "number" && typeof point.lng === "number" ? (point as unknown as LatLng) : null}
          radiusKm={typeof searched?.radiusKm === "number" ? searched.radiusKm : 25}
          canWiden={canWiden && r.canWiden === true}
          taskId={taskId}
          live={live}
        />
      </div>
    );
  }
  return (
    <div className="mt-2 space-y-2">
      {noteEl}
      {matches.length > 0 ? (
        <ul className="space-y-1" aria-label="Providers found">
          {matches.map((m) => {
            const mm = obj(m);
            const p = obj(mm?.provider);
            const area = obj(mm?.matchedArea);
            if (!p || typeof p.id !== "string") return null;
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-2 text-sm text-ink">
                <span className="font-medium">{String(p.businessName)}</span>
                <span className="inline-flex items-center gap-1 text-xs text-ink-subtle">
                  <MapPin className="size-3" aria-hidden />
                  {mm?.level === "locality" ? `Serves ${String(area?.locality)}` : `Serves ${String(area?.city)}`}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

export function ComparisonResult({ result, live }: { result: unknown; live?: LiveAvailability | null }) {
  const r = obj(result);
  if (!r) return null;
  const rows = (Array.isArray(r.rows) ? r.rows : []) as ComparisonRow[];
  const note = typeof r.note === "string" ? r.note : null;
  if (rows.length === 0) return note ? <p className="mt-2 text-sm text-ink-muted">{note}</p> : null;
  return (
    <div className="mt-3 space-y-3">
      <ul className="grid gap-3 sm:grid-cols-2" aria-label="Comparison">
        {rows.map((row) => (
          <li key={row.providerId} className="rounded-xl bg-paper p-4 ring-1 ring-line">
            <p className="font-medium text-ink">{row.name}</p>
            <p className="mt-0.5 text-xs text-ink-subtle">{row.match}</p>
            <dl className="mt-3 space-y-1.5 text-sm">
              <Field label="Offers" value={row.offer} />
              {row.specialities && row.specialities !== "Not stated" ? <Field label="Specialities" value={row.specialities} /> : null}
              {row.availabilityRaw ? <Field label="Availability" value={availabilityLabel(withLiveAvailability(row.availabilityRaw, row.providerId, live))} /> : null}
              <Field label="Price" value={row.price} />
              <Field label="Hours" value={row.hours ?? "Not stated"} />
              <Field label="Experience" value={row.experience ?? "Not stated"} />
              {row.languages && row.languages !== "Not stated" ? <Field label="Languages" value={row.languages} /> : null}
              <Field label="Ratings" value={row.ratings} />
              <div>
                <dt className="sr-only">Verification</dt>
                <dd>
                  <Badge tone="neutral">
                    <BadgeCheck className="size-3" aria-hidden /> {row.verification}
                  </Badge>
                </dd>
              </div>
              <Field label="Source" value={row.source} small />
            </dl>
          </li>
        ))}
      </ul>
      {note ? <p className="text-xs text-ink-subtle">{note}</p> : null}
    </div>
  );
}

function Field({ label, value, small }: { label: string; value: string; small?: boolean }) {
  return (
    <div className={small ? "text-xs text-ink-subtle" : undefined}>
      <dt className="inline font-medium text-ink">{label}: </dt>
      <dd className="inline text-ink-muted">{value}</dd>
    </div>
  );
}
