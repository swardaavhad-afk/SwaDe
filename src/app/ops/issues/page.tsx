import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Container } from "@/components/ui/container";
import { LocalTime } from "@/components/workspace/local-time";
import { STATUS_LABELS } from "@/domain/issues/issues";
import { cn } from "@/lib/cn";
import { requireStaff } from "@/server/auth/dal";
import { issueQueue, type QueueFilter } from "@/server/issues/ops";

export const metadata: Metadata = { title: "Issues", robots: { index: false } };

const FILTERS: { id: QueueFilter; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "overdue", label: "Overdue" },
  { id: "unassigned", label: "Unassigned" },
  { id: "mine", label: "Mine" },
  { id: "escalated", label: "Escalated" },
  { id: "resolved", label: "Resolved / closed" },
];

export default function IssuesPage({ searchParams }: PageProps<"/ops/issues">) {
  return (
    <Container className="max-w-5xl space-y-6 py-10">
      <div>
        <h1 className="font-display text-4xl text-ink">Issues</h1>
        <p className="mt-2 max-w-2xl text-ink-muted">
          Problems reported by customers and providers. Overdue (first response past the SLA) and urgent issues come first. Hear both
          sides before resolving, and record outcomes honestly: SwaDe doesn&apos;t issue refunds or penalties.
        </p>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-surface-muted" />}>
        <Queue searchParams={searchParams} />
      </Suspense>
    </Container>
  );
}

const SEVERITY_TONE = { urgent: "danger", high: "amber", normal: "neutral", low: "neutral" } as const;

async function Queue({ searchParams }: { searchParams: PageProps<"/ops/issues">["searchParams"] }) {
  const { user, role } = await requireStaff("/ops/issues");
  const sp = await searchParams;
  const filter = (FILTERS.find((f) => f.id === sp.filter)?.id ?? "open") as QueueFilter;
  const items = await issueQueue({ userId: user.id, role }, filter);
  return (
    <div className="space-y-4">
      <nav aria-label="Filter issues" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.id}
            href={`/ops/issues?filter=${f.id}`}
            aria-current={f.id === filter ? "page" : undefined}
            className={cn("rounded-full px-3 py-1.5 text-sm ring-1", f.id === filter ? "bg-ink text-paper ring-ink" : "text-ink-muted ring-line hover:text-ink")}
          >
            {f.label}
          </Link>
        ))}
      </nav>
      {items.length === 0 ? (
        <p className="rounded-2xl bg-surface p-6 text-ink-muted ring-1 ring-line">No issues here.</p>
      ) : (
        <ul className="space-y-2" aria-label="Issues">
          {items.map((i) => (
            <li key={i.id} data-testid="ops-issue">
              <Link href={`/ops/issues/${i.id}`} className="block rounded-xl bg-surface p-4 ring-1 ring-line hover:bg-surface-muted">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={SEVERITY_TONE[i.severity]}>{i.severity}</Badge>
                  {i.overdue ? <Badge tone="danger">SLA overdue</Badge> : null}
                  <span className="font-medium text-ink">{i.summary}</span>
                </div>
                <p className="mt-1 text-sm text-ink-muted">
                  {i.category} · by the {i.reporterRole}
                  {i.providerName ? ` · ${i.providerName}` : ""} · {STATUS_LABELS[i.status]}
                </p>
                <p className="mt-1 text-xs text-ink-subtle">
                  {i.assignee ? `Owner: ${i.assignee}` : "Unassigned"} · reported <LocalTime iso={i.createdAt} mode="relative" /> · first response due{" "}
                  <LocalTime iso={i.slaDueAt} />
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
