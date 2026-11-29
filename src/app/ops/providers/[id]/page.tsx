import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { AvailabilityControls } from "@/components/providers/availability-controls";
import { ListingControls } from "@/components/providers/listing-controls";
import { ReviewForm } from "@/components/providers/review-form";
import { reviewOutstanding } from "@/domain/providers/portal";
import { Badge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/field";
import { Container } from "@/components/ui/container";
import { LocalTime } from "@/components/workspace/local-time";
import { SOURCE_LABELS } from "@/domain/providers/schemas";
import { requireStaff } from "@/server/auth/dal";
import { listCategories } from "@/server/catalog/service";
import { getProviderForStaff } from "@/server/providers/service";
import { LISTING_TONE } from "@/components/providers/listing-tone";

export const metadata: Metadata = {
  title: "Provider · Team",
  robots: { index: false },
};

export default function ProviderReviewPage({ params, searchParams }: PageProps<"/ops/providers/[id]">) {
  return (
    <Container className="max-w-3xl py-10">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-surface-muted" />}>
        <Review params={params} searchParams={searchParams} />
      </Suspense>
    </Container>
  );
}

async function Review({
  params,
  searchParams,
}: {
  params: PageProps<"/ops/providers/[id]">["params"];
  searchParams: PageProps<"/ops/providers/[id]">["searchParams"];
}) {
  await requireStaff("/ops/providers");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!z.uuid().safeParse(id).success) notFound();
  const [p, categories] = await Promise.all([getProviderForStaff(id), listCategories()]);
  if (!p) notFound();
  const label = (c: string) => categories.find((x) => x.id === c)?.label ?? c;

  return (
    <div className="space-y-6">
      {sp.created === "1" ? <FormAlert tone="accent">Provider saved as pending. Review the details, then list them.</FormAlert> : null}
      {reviewOutstanding(p.events) ? (
        <section className="space-y-3 rounded-[1.25rem] bg-amber-soft/60 p-5 ring-1 ring-amber/20" data-testid="review-needed">
          <p className="text-sm font-semibold text-ink">Review needed: the provider added services or areas while listed</p>
          <p className="text-sm text-ink-muted">Their listing stays live. Check the new services or areas with them, then record it.</p>
          <ReviewForm providerId={p.id} />
        </section>
      ) : null}
      <div>
        <h1 className="font-display text-4xl text-ink">{p.business_name}</h1>
        <div className="mt-2 flex flex-wrap gap-2">
          <Badge tone={LISTING_TONE[p.listing_status] ?? "neutral"}>{p.listing_status}</Badge>
          <Badge tone="neutral">{p.verification_status}</Badge>
        </div>
      </div>

      <section className="rounded-[1.25rem] bg-surface p-5 ring-1 ring-line">
        <h2 className="text-sm font-semibold text-ink">Listing</h2>
        <p className="mt-1 text-sm text-ink-muted">
          Listed providers appear in customer searches for their services and areas (without contact details). Verification isn&apos;t
          available yet, so all providers show as not verified.
        </p>
        <div className="mt-3">
          <ListingControls providerId={p.id} status={p.listing_status} />
        </div>
      </section>

      {p.listing_status === "listed" ? (
        <section className="rounded-[1.25rem] bg-surface p-5 ring-1 ring-line">
          <h2 className="text-sm font-semibold text-ink">Available now</h2>
          <div className="mt-2">
            <AvailabilityControls mode="staff" providerId={p.id} availableUntil={p.available_until} />
          </div>
        </section>
      ) : null}

      <section className="rounded-[1.25rem] bg-surface p-5 ring-1 ring-line">
        <h2 className="text-sm font-semibold text-ink">Details</h2>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <Item label="Contact person" value={p.contact_name ?? "Not given"} />
          <Item label="Mobile (private)" value={p.phone} />
          <Item label="Email (private)" value={p.email ?? "Not given"} />
          <Item label="Services" value={p.categories.map(label).join(", ")} />
          <Item label="Specialities" value={p.subcategories.join(", ") || "Not stated"} />
          <Item label="Working hours (provider-stated)" value={p.working_hours ?? "Not stated"} />
          <Item
            label="Years in business (provider-stated)"
            value={p.years_in_business === null ? "Not stated" : String(p.years_in_business)}
          />
          <Item label="Languages" value={p.languages.join(", ") || "Not stated"} />
          <Item label="Areas" value={p.areas.map((a) => `${a.locality}, ${a.city}`).join("; ")} />
          <Item
            label="Base location (private)"
            value={
              p.base_lat !== null && p.base_lng !== null
                ? `${p.base_lat}, ${p.base_lng} · travels up to ${p.service_radius_km} km`
                : "Not set: matched by areas"
            }
          />
          <Item label="Scheduled requests" value={p.accepts_scheduling ? "Accepts (provider-stated)" : "Not stated"} />
          <Item label="Charges (provider-stated)" value={p.serviceDetails ?? "Not stated"} />
          <Item label="What they offer" value={p.description ?? "Not stated"} wide />
        </dl>
      </section>

      <section className="rounded-[1.25rem] bg-surface p-5 ring-1 ring-line">
        <h2 className="text-sm font-semibold text-ink">Source and consent</h2>
        <dl className="mt-3 grid gap-3 text-sm">
          <Item label="Source" value={SOURCE_LABELS[p.source]} />
          <Item label="Source note" value={p.source_note} />
          <div>
            <dt className="text-xs font-medium tracking-wide text-ink-subtle uppercase">Consent recorded</dt>
            <dd className="mt-0.5 text-ink">
              <LocalTime iso={p.consent_at} />
            </dd>
          </div>
        </dl>
      </section>

      <section className="rounded-[1.25rem] bg-surface p-5 ring-1 ring-line">
        <h2 className="text-sm font-semibold text-ink">History</h2>
        <ol className="mt-3 space-y-2 text-sm">
          {p.events.map((e) => (
            <li key={e.id} className="flex flex-wrap gap-x-2 text-ink">
              <span className="font-medium">{e.type.replace(/_/g, " ")}</span>
              <span className="text-ink-subtle">
                by {e.actor_role} · <LocalTime iso={e.created_at} />
              </span>
              {changedFields(e.data) ? <span className="basis-full text-xs text-ink-muted">Changed: {changedFields(e.data)}</span> : null}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function Item({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <dt className="text-xs font-medium tracking-wide text-ink-subtle uppercase">{label}</dt>
      <dd className="mt-0.5 break-words text-ink">{value}</dd>
    </div>
  );
}

/** "Changed: services, charges" for provider profile edits (field names only, no values). */
function changedFields(data: unknown): string | null {
  const d = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
  const fields = d && Array.isArray(d.fields) ? d.fields.filter((f): f is string => typeof f === "string") : [];
  const added = d && Array.isArray(d.added_categories) && d.added_categories.length ? ` (added services: ${d.added_categories.join(", ")})` : "";
  return fields.length ? `${fields.join(", ")}${added}` : null;
}
