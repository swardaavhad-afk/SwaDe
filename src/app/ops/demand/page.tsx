import type { Metadata } from "next";
import { Suspense } from "react";
import { ActionForm } from "@/components/ops/action-form";
import { Badge } from "@/components/ui/badge";
import { Container } from "@/components/ui/container";
import { LocalTime } from "@/components/workspace/local-time";
import { requireStaff } from "@/server/auth/dal";
import { setDemandStatusAction } from "@/server/catalog/actions";
import { demandSummary } from "@/server/demand/service";

export const metadata: Metadata = { title: "Demand · Team", robots: { index: false } };

export default function DemandPage() {
  return (
    <Container className="max-w-4xl py-10">
      <h1 className="font-display text-4xl text-ink">Demand</h1>
      <p className="mt-1 text-sm leading-relaxed text-ink-muted">
        Customers asked SwaDe to find providers where none were listed. Recruit providers for the most-requested services and areas,
        always with the provider&apos;s consent. No customer details are shown here.
      </p>
      <Suspense fallback={<div className="mt-8 h-64 animate-pulse rounded-2xl bg-surface-muted" />}>
        <Summary />
      </Suspense>
    </Container>
  );
}

async function Summary() {
  await requireStaff("/ops/demand");
  const rows = await demandSummary();
  if (rows.length === 0) {
    return (
      <div className="mt-8 rounded-[1.5rem] bg-surface p-10 text-center ring-1 ring-line">
        <p className="text-ink-muted">No open requests yet.</p>
      </div>
    );
  }
  return (
    <ul className="mt-8 divide-y divide-line rounded-[1.5rem] bg-surface ring-1 ring-line">
      {rows.map((r) => (
        <li key={`${r.categoryId}|${r.area}`} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-medium text-ink">
              {r.categoryLabel} · <span className="capitalize">{r.area}</span>
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-subtle">
              <Badge tone="amber">{r.open} open</Badge>
              {r.recruiting ? <Badge tone="accent">{r.recruiting} recruiting</Badge> : null}
              {r.fulfilled ? <Badge tone="neutral">{r.fulfilled} fulfilled</Badge> : null}
              <span>
                Latest <LocalTime iso={r.latest} mode="relative" />
              </span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <ActionForm action={setDemandStatusAction} hidden={{ ids: r.ids.join(","), status: "recruiting" }} label="Mark recruiting" />
            <ActionForm action={setDemandStatusAction} hidden={{ ids: r.ids.join(","), status: "fulfilled" }} label="Fulfilled" />
            <ActionForm action={setDemandStatusAction} hidden={{ ids: r.ids.join(","), status: "closed" }} label="Close" variant="ghost" />
          </div>
        </li>
      ))}
    </ul>
  );
}
