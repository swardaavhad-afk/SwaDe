import { Check, Clock, Hand, Lock, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CAPABILITIES, type StepKind } from "@/domain/plans/capabilities";
import { cn } from "@/lib/cn";
import type { LiveAvailability } from "@/domain/geo/nearby";
import type { ApprovalRow, PlanRow, StepRow } from "@/server/tasks/queries";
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
}: {
  live?: LiveAvailability | null;
  plan: PlanRow & { steps: StepRow[] };
  approvals?: ApprovalRow[];
  taskId?: string;
  canSearchAgain?: boolean;
  demandRequested?: boolean;
}) {
  const done = plan.steps.filter((s) => s.status === "done").length;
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
                {step.kind === "compare_options" && isDone ? <ComparisonResult result={step.result} live={live} /> : null}
                {step.kind === "approve" && !approval && !isDone ? (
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
