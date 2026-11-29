import { Check, Clock, Hand, Lock, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CAPABILITIES, type StepKind } from "@/domain/plans/capabilities";
import { cn } from "@/lib/cn";
import type { LiveAvailability } from "@/domain/geo/nearby";
import type { ApprovalRow, PlanRow, StepRow } from "@/server/tasks/queries";
import { BookingPanel } from "@/components/bookings/booking-panel";
import { AskMoreProviders } from "@/components/quotes/ask-more";
import { QuoteComparison, RequestStatusList } from "@/components/quotes/quote-results";
import { ShortlistForm } from "@/components/quotes/shortlist-form";
import type { BookingRow, QuotationRow, QuoteRequestRow } from "@/server/tasks/queries";
import { ApprovalCard } from "./approval-card";
import { ComparisonResult, SearchResult } from "./discovery-results";
import { RequestProviders } from "./request-providers";
import { SearchAgain } from "./search-again";

/**
 * The task plan. Every step says honestly whether SwaDe can do it today, and
 * who would do it (SwaDe directly, a SwaDe team member, or you).
 */

function availabilityLabel(step: StepRow, approval: ApprovalRow | undefined): { text: string; tone: "accent" | "amber" | "neutral" } {
  if (step.kind === "approve") {
    if (approval?.status === "pending") return { text: "Waiting for your decision", tone: "amber" };
    if (step.status === "done" || approval?.status === "approved" || approval?.status === "consumed") return { text: "Approved by you", tone: "accent" };
    if (approval?.status === "declined") return { text: "Declined by you", tone: "neutral" };
    if (approval?.status === "expired") return { text: "Request expired", tone: "neutral" };
    return { text: "Waiting for earlier steps", tone: "neutral" };
  }
  if (step.status === "done") return { text: "Done", tone: "accent" };
  if (step.status === "in_progress" && step.kind === "collect_quotes") return { text: "Waiting for replies", tone: "amber" };
  if (step.status === "in_progress" && step.kind === "track") return { text: "In progress", tone: "amber" };
  if (step.availability === "available") return { text: "Ready", tone: "accent" };
  const arrives = CAPABILITIES[step.kind as StepKind]?.arrivesIn;
  if (step.availability === "coming_soon") return { text: arrives ? `Coming soon · ${arrives}` : "Coming soon", tone: "amber" };
  return { text: arrives ? `Not available yet · ${arrives}` : "Not available yet", tone: "neutral" };
}

const MODE_COPY: Record<StepRow["execution_mode"], string> = {
  direct: "SwaDe",
  assisted: "SwaDe team member",
  guided: "You, with SwaDe's guidance",
  unsupported: "Not supported",
};

function briefOf(step: StepRow): string | null {
  // The send step's result is the brief that WAS sent; it's shown with the request statuses instead.
  if (step.kind === "send_requests") return null;
  const r = step.result;
  return r && typeof r === "object" && !Array.isArray(r) && typeof r.brief === "string" ? r.brief : null;
}

function gapOf(result: unknown): string {
  return result && typeof result === "object" && !Array.isArray(result) && typeof (result as { gap?: unknown }).gap === "string"
    ? String((result as { gap: string }).gap)
    : "none";
}

function noteOf(step: StepRow): string | null {
  const r = step.result;
  return r && typeof r === "object" && !Array.isArray(r) && typeof r.note === "string" ? r.note : null;
}

export function PlanView({
  plan,
  approvals = [],
  taskId,
  canSearchAgain = false,
  demandRequested = false,
  live,
  quoteRequests = [],
  quotations = [],
  shortlist,
  askMore = null,
  booking = null,
  choose = null,
}: {
  /** The task's latest booking (and earlier ones that ended), if any. */
  booking?: { current: BookingRow; earlier: BookingRow[] } | null;
  /** When the customer can book a quote now. */
  choose?: { taskId: string; defaultPhone: string } | null;
  /** Providers the customer may still ask (another round), or null when they can't right now. */
  askMore?: { remaining: number } | null;
  live?: LiveAvailability | null;
  quoteRequests?: QuoteRequestRow[];
  quotations?: QuotationRow[];
  /** Providers the customer can pick to ask for quotes (only when the plan can send requests). */
  shortlist?: {
    candidates: { id: string; name: string; note?: string }[];
    hasBudget: boolean;
    /** Most providers that can be picked now (shortlist size, or what's left of the per-task cap). */
    max: number;
    /** Providers found but left out because they were asked in an earlier round. */
    alreadyAsked: number;
  } | null;
  plan: PlanRow & { steps: StepRow[] };
  approvals?: ApprovalRow[];
  taskId?: string;
  canSearchAgain?: boolean;
  demandRequested?: boolean;
}) {
  const done = plan.steps.filter((s) => s.status === "done").length;
  // A new round's plan hasn't sent anything yet: keep the earlier replies in view.
  const earlier = quoteRequests.length > 0 && !plan.steps.some((s) => s.kind === "send_requests" && s.status === "done");
  return (
    <section aria-labelledby="plan-title" className="rounded-[1.25rem] bg-surface p-5 ring-1 ring-line sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="plan-title" className="text-base font-semibold text-ink">
          Plan
        </h2>
        <p className="text-xs text-ink-subtle">
          {done} of {plan.steps.length} steps done{plan.version > 1 ? ` · version ${plan.version}` : ""}
        </p>
      </div>
      {earlier ? (
        <div className="mt-4 rounded-xl bg-paper p-4 ring-1 ring-line" data-testid="earlier-replies">
          <p className="text-sm font-medium text-ink">Replies to your earlier requests</p>
          <RequestStatusList requests={quoteRequests} />
          <QuoteComparison requests={quoteRequests} quotations={quotations} choose={choose} />
        </div>
      ) : null}
      <ol className="mt-4 space-y-0">
        {plan.steps.map((step, i) => {
          // Latest approval request for this step, if any.
          const approval = approvals.find((a) => a.step_id === step.id);
          const label = availabilityLabel(step, approval);
          const brief = briefOf(step);
          const note = noteOf(step);
          const isDone = step.status === "done";
          return (
            <li key={step.id} className="relative flex gap-3 pb-5 last:pb-0">
              {i < plan.steps.length - 1 ? (
                <span aria-hidden className="absolute top-7 bottom-0 left-[0.8125rem] w-px bg-line-strong" />
              ) : null}
              <span
                aria-hidden
                className={cn(
                  "relative flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ring-1",
                  isDone ? "bg-accent text-white ring-accent" : "bg-surface text-ink-subtle ring-line-strong",
                )}
              >
                {isDone ? <Check className="size-3.5" /> : step.position}
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <p className={cn("text-sm font-medium", isDone ? "text-ink" : "text-ink")}>{step.title}</p>
                  <Badge tone={label.tone}>
                    {isDone ? <Check className="size-3" aria-hidden /> : <Clock className="size-3" aria-hidden />}
                    {label.text}
                  </Badge>
                  {step.requires_approval ? (
                    <Badge tone="neutral">
                      <Hand className="size-3" aria-hidden /> Needs your approval
                    </Badge>
                  ) : null}
                </div>
                <p className="mt-0.5 text-sm text-ink-muted">{step.description}</p>
                {!isDone && step.execution_mode === "assisted" ? (
                  <p className="mt-1 flex items-center gap-1 text-xs text-ink-subtle">
                    <Users className="size-3" aria-hidden /> Will be handled by a {MODE_COPY.assisted}
                  </p>
                ) : null}
                {note && step.kind !== "find_providers" && step.kind !== "compare_options" ? (
                  <p className="mt-1 text-xs text-ink-subtle">{note}</p>
                ) : null}
                {step.kind === "find_providers" && isDone ? (
                  <>
                    <SearchResult result={step.result} taskId={taskId} canWiden={canSearchAgain} live={live} />
                    {taskId && canSearchAgain && gapOf(step.result) !== "none" && gapOf(step.result) !== "no_category" ? (
                      <RequestProviders taskId={taskId} requested={demandRequested} />
                    ) : null}
                    {canSearchAgain && taskId ? <SearchAgain taskId={taskId} /> : null}
                  </>
                ) : null}
                {step.kind === "book" && booking ? <BookingPanel booking={booking.current} earlier={booking.earlier} /> : null}
                {step.kind === "compare_options" && isDone ? <ComparisonResult result={step.result} live={live} /> : null}
                {step.kind === "send_requests" && isDone ? <RequestStatusList requests={quoteRequests} /> : null}
                {step.kind === "collect_quotes" && (step.status === "in_progress" || isDone) ? (
                  <>
                    <QuoteComparison requests={quoteRequests} quotations={quotations} choose={choose} />
                    {askMore && taskId ? <AskMoreProviders taskId={taskId} remaining={askMore.remaining} /> : null}
                  </>
                ) : null}
                {step.kind === "approve" &&
                (!approval || approval.status === "declined" || approval.status === "expired") &&
                !isDone &&
                step.action_kind === "send_quotation_request" &&
                shortlist &&
                taskId ? (
                  shortlist.candidates.length > 0 ? (
                    <ShortlistForm
                      taskId={taskId}
                      candidates={shortlist.candidates}
                      hasBudget={shortlist.hasBudget}
                      max={shortlist.max}
                      alreadyAsked={shortlist.alreadyAsked}
                    />
                  ) : shortlist.alreadyAsked > 0 ? (
                    <p className="mt-1 text-xs text-ink-subtle" data-testid="no-new-providers">
                      SwaDe found no providers you haven&apos;t already asked. More providers may join over time: use &ldquo;Search
                      again&rdquo; above to check.
                    </p>
                  ) : (
                    <p className="mt-1 text-xs text-ink-subtle">Once SwaDe finds providers, you can pick which ones to ask.</p>
                  )
                ) : step.kind === "approve" && step.action_kind === "confirm_paid_booking" && !isDone && choose ? (
                  <p className="mt-1 text-xs text-ink-subtle">Choose a quote above to book. You&apos;ll see exactly what happens and approve it here.</p>
                ) : step.kind === "approve" && !approval && !isDone ? (
                  <p className="mt-1 text-xs text-ink-subtle">
                    SwaDe will ask for your approval here once there&apos;s something concrete to approve, such as a provider and a price.
                  </p>
                ) : null}
                {approval?.status === "pending" ? (
                  <ApprovalCard
                    id={approval.id}
                    summary={approval.summary}
                    risk={approval.risk}
                    amountMinor={approval.amount_minor}
                    expiresAt={approval.expires_at}
                    details={approval.details}
                  />
                ) : null}
                {brief ? (
                  <details className="mt-2 rounded-xl bg-paper ring-1 ring-line">
                    <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-accent">View the brief</summary>
                    <pre className="overflow-x-auto px-3 pb-3 font-sans text-sm leading-relaxed whitespace-pre-wrap text-ink">
                      {brief}
                    </pre>
                    <p className="flex items-center gap-1 border-t border-line px-3 py-2 text-xs text-ink-subtle">
                      <Lock className="size-3" aria-hidden /> Not sent to anyone. Sending needs your approval.
                    </p>
                  </details>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-5 border-t border-line pt-3 text-xs text-ink-subtle">
        SwaDe will not contact anyone, share your details, book or pay without your approval.
      </p>
    </section>
  );
}
