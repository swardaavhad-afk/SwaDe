import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EvidenceGallery, IssueTimeline } from "@/components/issues/issue-timeline";
import { PartyReplyForm, WithdrawForm } from "@/components/issues/party-forms";
import { Badge } from "@/components/ui/badge";
import { LocalTime } from "@/components/workspace/local-time";
import { CATEGORY_LABELS, isIssueOpen, OUTCOME_LABELS, STATUS_LABELS, type IssueOutcome } from "@/domain/issues/issues";
import { partyIssueView } from "@/server/issues/queries";

export const metadata: Metadata = { title: "Issue", robots: { index: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function IssuePage({ params }: PageProps<"/app/issues/[id]">) {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-8">
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-surface-muted" />}>
        <Body params={params} />
      </Suspense>
    </div>
  );
}

async function Body({ params }: { params: PageProps<"/app/issues/[id]">["params"] }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const view = await partyIssueView(id); // RLS: only the customer or the booked provider
  if (!view) notFound();
  const { issue, role } = view;
  const open = isIssueOpen(issue.status);
  const otherParty = role === "customer" ? (issue.provider_name ?? "the provider") : "the customer";
  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-ink-subtle">
          {CATEGORY_LABELS[issue.category]} ·{" "}
          {role === "customer" && view.task ? (
            <Link href={`/app/tasks/${view.task.id}`} className="text-accent hover:underline">
              {view.task.title}
            </Link>
          ) : issue.provider_name ? (
            `Booking with ${issue.provider_name}`
          ) : (
            "Booking"
          )}
        </p>
        <h1 className="mt-1 text-lg font-semibold tracking-[-0.01em] text-ink">{issue.summary}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Badge tone={open ? "amber" : "accent"} data-testid="issue-status">
            {STATUS_LABELS[issue.status]}
          </Badge>
          <span className="text-xs text-ink-subtle">
            Reported by {issue.reporter_role === role ? "you" : `the ${issue.reporter_role}`} · <LocalTime iso={issue.created_at} />
          </span>
        </div>
      </div>

      {issue.outcome ? (
        <section aria-label="Outcome" className="rounded-[1.25rem] bg-accent-soft p-5 text-accent-ink ring-1 ring-accent/15" data-testid="issue-outcome">
          <p className="text-sm font-semibold">{OUTCOME_LABELS[issue.outcome as IssueOutcome]}</p>
          {issue.resolution_note ? <p className="mt-1 text-sm whitespace-pre-wrap">{issue.resolution_note}</p> : null}
          <p className="mt-2 text-xs">SwaDe doesn&apos;t handle payments, so outcomes never include refunds or charges through SwaDe.</p>
        </section>
      ) : open ? (
        <p className="rounded-xl bg-surface p-4 text-sm text-ink-muted ring-1 ring-line">
          {issue.first_response_at
            ? "A SwaDe team member is looking into this."
            : "The SwaDe team will respond soon. Urgent safety reports come first."}{" "}
          Both sides can add details and photos here.
        </p>
      ) : null}

      <section aria-labelledby="report-title" className="rounded-[1.25rem] bg-surface p-5 ring-1 ring-line">
        <h2 id="report-title" className="text-sm font-semibold text-ink">
          The report
        </h2>
        <p className="mt-2 text-sm whitespace-pre-wrap text-ink">{issue.description}</p>
      </section>

      {view.evidence.length ? (
        <section aria-labelledby="photos-title" className="space-y-2">
          <h2 id="photos-title" className="text-sm font-semibold text-ink">
            Photos
          </h2>
          <EvidenceGallery items={view.evidence} viewer="party" />
        </section>
      ) : null}

      <section aria-labelledby="timeline-title" className="space-y-3">
        <h2 id="timeline-title" className="text-sm font-semibold text-ink">
          Timeline
        </h2>
        <IssueTimeline messages={view.messages} events={view.events} viewer={role} />
      </section>

      {open ? (
        <section className="space-y-4 rounded-[1.25rem] bg-surface p-5 ring-1 ring-line">
          <PartyReplyForm issueId={issue.id} otherParty={issue.booking_id ? otherParty : "the SwaDe team"} />
          {issue.reporter_role === role && issue.status !== "escalated" ? <WithdrawForm issueId={issue.id} /> : null}
        </section>
      ) : (
        <p className="text-sm text-ink-muted">This issue is {issue.status}. If something else went wrong, report a new problem.</p>
      )}
    </div>
  );
}
