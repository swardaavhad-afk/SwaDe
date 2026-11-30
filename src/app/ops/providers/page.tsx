import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LISTING_TONE } from "@/components/providers/listing-tone";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { LocalTime } from "@/components/workspace/local-time";
import { requireStaff } from "@/server/auth/dal";
import { listProvidersForStaff } from "@/server/providers/service";

export const metadata: Metadata = { title: "Providers · Team", robots: { index: false } };

export default function OpsProvidersPage() {
  return (
    <Container className="max-w-4xl py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl text-ink">Providers</h1>
          <p className="mt-1 text-sm text-ink-muted">Anywhere in India · all catalog services. Pin a base location so customers nearby find them. Only add providers who agreed to be listed. No scraped data.</p>
        </div>
        <Link href="/ops/providers/new" className={buttonClasses("primary", "sm")}>
          Add provider
        </Link>
      </div>
      <Suspense fallback={<div className="mt-8 h-64 animate-pulse rounded-2xl bg-surface-muted" />}>
        <List />
      </Suspense>
    </Container>
  );
}

async function List() {
  await requireStaff("/ops/providers");
  const providers = await listProvidersForStaff();
  if (providers.length === 0) {
    return (
      <div className="mt-8 rounded-[1.5rem] bg-surface p-10 text-center ring-1 ring-line">
        <p className="text-ink-muted">No providers yet. Add the first one you&apos;ve onboarded, or share the registration page: /providers/join</p>
      </div>
    );
  }
  return (
    <ul className="mt-8 divide-y divide-line rounded-[1.5rem] bg-surface ring-1 ring-line">
      {providers.map((p) => (
        <li key={p.id}>
          <Link href={`/ops/providers/${p.id}`} className="flex flex-col gap-1 p-4 hover:bg-surface-muted/50 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium text-ink">{p.business_name}</p>
              <p className="text-xs text-ink-subtle">
                {p.source.replace("_", " ")} · added <LocalTime iso={p.created_at} mode="date" />
              </p>
            </div>
            <div className="flex gap-2">
              <Badge tone={LISTING_TONE[p.listing_status] ?? "neutral"}>{p.listing_status}</Badge>
              <Badge tone="neutral">{p.verification_status}</Badge>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
