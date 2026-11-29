import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EvidenceGallery, IssueTimeline } from "@/components/issues/issue-timeline";
import { StaffIssueActions } from "@/components/issues/staff-actions";
import { Badge } from "@/components/ui/badge";
import { Container } from "@/components/ui/container";
import { LocalTime } from "@/components/workspace/local-time";
import { formatIst, priceLine } from "@/domain/bookings/bookings";
import { CATEGORY_LABELS, OUTCOME_LABELS, STATUS_LABELS, type IssueOutcome } from "@/domain/issues/issues";
import { requireStaff } from "@/server/auth/dal";
import { issueDetail, staffMembers } from "@/server/issues/ops";

export const metadata: Metadata = { title: "Issue", robots: { index: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function OpsIssuePage({ params }: PageProps<"/ops/issues/[id]">) {
  return (
    <Container className="max-w-5xl py-10">
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-surface-muted" />}>
        <Body params={params} />
      </Suspense>
    </Container>
  );
}

async function Body({ params }: { params: PageProps<"/ops/issues/[id]">["params"] }) {
  const { user, role } = await requireStaff("/ops/issues");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [d, staff] = await Promise.all([issueDetail(id), staffMembers()]);
  if (!d) notFound();
  const { issue: i } = d;
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
      <div className="min-w-0 space-y-6">
        <div>
          <Link href="/ops/issues" className="text-sm text-accent hover:underline">
            ← Issues
          </Link>
          <p className="mt-3 text-sm text-ink-subtle">
            {CATEGORY_LABELS[i.category]} · reported by the {i.reporter_role} · <LocalTime iso={i.created_at} />
          </p>
          <h1 className="mt-1 text-xl font-semibold text-ink">{i.summary}</h1>
          <div className="mt-2 flex flex-wrap gap-2">
            <Badge tone={i.severity === "urgent" ? "danger" : i.severity === "high" ? "amber" : "neutral"}>{i.severity}</Badge>
            <Badge tone="neutral" data-testid="ops-issue-status">
              {STATUS_LABELS[i.status]}
            </Badge>
            {d.overdue ? <Badge tone="danger">SLA overdue</Badge> : null}
          </div>
        </div>
        <section className="rounded-[1.25rem] bg-surface p-5 ring-1 ring-line">
          <p className="text-sm whitespace-pre-wrap text-ink">{i.description}</p>
        </section>
        {i.outcome ? (
          <section className="rounded-[1.25rem] bg-accent-soft p-5 text-accent-ink ring-1 ring-accent/15">
            <p className="text-sm font-semibold">{OUTCOME_LABELS[i.outcome as IssueOutcome]}</p>
            <p className="mt-1 text-sm whitespace-pre-wrap">{i.resolution_note}</p>
          </section>
        ) : null}
        {d.evidence.length ? <EvidenceGallery items={d.evidence} viewer="staff" /> : null}
        <section className="space-y-3" aria-labelledby="audit-title">
          <h2 id="audit-title" className="text-sm font-semibold text-ink">
            Timeline and audit trail
          </h2>
          <IssueTimeline messages={d.messages} events={d.events} viewer="staff" />
        </section>
        <section className="rounded-[1.25rem] bg-surface p-5 ring-1 ring-line">
          <StaffIssueActions
            issueId={i.id}
            status={i.status}
            severity={i.severity}
            assignedTo={i.assigned_to}
            me={user.id}
            isAdmin={role === "admin"}
            staff={staff}
            hasProvider={Boolean(i.provider_id)}
          />
        </section>
      </div>
      <aside className="space-y-4 text-sm">
        <div className="rounded-xl bg-surface p-4 ring-1 ring-line">
          <p className="font-medium text-ink">SLA</p>
          <p className="text-ink-muted">
            First response due <LocalTime iso={i.sla_due_at} />
          </p>
          <p className="text-ink-muted">{i.first_response_at ? <>Responded <LocalTime iso={i.first_response_at} /></> : "No team response yet"}</p>
          <p className="mt-2 text-ink-muted">Owner: {d.assigneeName ?? "Unassigned"}</p>
        </div>
        <div className="rounded-xl bg-surface p-4 ring-1 ring-line">
          <p className="font-medium text-ink">Customer</p>
          <p className="text-ink-muted">{d.customerName ?? "Unknown"}</p>
          {d.task ? <p className="text-ink-muted">Task: {d.task.title} ({d.task.state})</p> : null}
        </div>
        {i.provider_name ? (
          <div className="rounded-xl bg-surface p-4 ring-1 ring-line">
            <p className="font-medium text-ink">Provider</p>
            <p className="text-ink-muted">{i.provider_name}</p>
            <p className="text-ink-muted">
              {d.providerContact ? `${d.providerContact} · ` : ""}
              {d.providerPhone ?? "No phone on record"}
            </p>
          </div>
        ) : null}
        {d.booking ? (
          <div className="rounded-xl bg-surface p-4 ring-1 ring-line">
            <p className="font-medium text-ink">Booking</p>
            <p className="text-ink-muted">Status: {d.booking.status}{d.booking.cancelled_by ? ` (by ${d.booking.cancelled_by})` : ""}</p>
            {d.booking.scheduled_for ? <p className="text-ink-muted">Visit: {formatIst(d.booking.scheduled_for)}</p> : null}
            <p className="text-ink-muted">
              Quoted: {priceLine({ priceType: d.booking.price_type, amountMinor: d.booking.approved_amount_minor === null ? null : Number(d.booking.approved_amount_minor), visitChargeMinor: null })}
            </p>
            {d.booking.final_amount_minor !== null ? <p className="text-ink-muted">Final (provider-stated): ₹{(Number(d.booking.final_amount_minor) / 100).toLocaleString("en-IN")}</p> : null}
          </div>
        ) : null}
      </aside>
    </div>
  );
}
