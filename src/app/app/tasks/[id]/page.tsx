import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CancelTask } from "@/components/workspace/cancel-task";
import { ClearDraftOnMount } from "@/components/workspace/clear-draft";
import { LocalTime } from "@/components/workspace/local-time";
import { MessageComposer } from "@/components/workspace/message-composer";
import { StateBadge } from "@/components/workspace/state-badge";
import { Thread } from "@/components/workspace/thread";
import { missingFields } from "@/domain/ai/turn-outcome";
import { extractedRequirementsSchema, type ExtractedRequirements } from "@/domain/ai/turn-schema";
import { FIELD_LABELS, INTENT_LABELS, INTENTS, type Intent } from "@/domain/intents/catalog";
import { checkTransition } from "@/domain/tasks/state-machine";
import { TASK_STATE_LABELS, TERMINAL_STATES } from "@/domain/tasks/states";
import { isAiAvailable } from "@/server/ai/registry";
import { getMyTask, type EventRow, type TaskDetail } from "@/server/tasks/queries";

export const metadata: Metadata = { title: "Task", robots: { index: false } };

export default function TaskPage({ params }: PageProps<"/app/tasks/[id]">) {
  return (
    <Suspense fallback={<TaskSkeleton />}>
      <Task params={params} />
    </Suspense>
  );
}

async function Task({ params }: { params: PageProps<"/app/tasks/[id]">["params"] }) {
  const { id } = await params;
  const detail = await getMyTask(id);
  if (!detail) notFound();
  const { task, messages } = detail;
  const closed = TERMINAL_STATES.has(task.state);
  const ai = isAiAvailable();

  return (
    <div className="flex flex-1 flex-col xl:grid xl:grid-cols-[1fr_20rem]">
      <ClearDraftOnMount />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-b border-line px-4 py-4 sm:px-8">
          <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="min-w-0 flex-1 basis-full text-lg font-semibold tracking-[-0.01em] text-ink sm:basis-auto">
              {task.title}
            </h1>
            <StateBadge state={task.state} />
          </div>
        </header>

        {/* Details collapse on small screens; they sit in the side panel on wide ones. */}
        <details className="group border-b border-line px-4 sm:px-8 xl:hidden">
          <summary className="mx-auto flex max-w-3xl cursor-pointer items-center justify-between py-3 text-sm font-medium text-ink-muted">
            Task details
            <span aria-hidden className="text-ink-subtle transition-transform group-open:rotate-180">
              ▾
            </span>
          </summary>
          <div className="mx-auto max-w-3xl pb-4">
            <TaskDetails detail={detail} ai={ai} />
          </div>
        </details>

        <div className="flex-1 px-4 py-8 sm:px-8">
          <div className="mx-auto max-w-3xl">
            <Thread messages={messages} />
          </div>
        </div>

        <div className="sticky bottom-0 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur sm:px-8">
          <div className="mx-auto max-w-3xl">
            {closed ? (
              <p className="py-2 text-center text-sm text-ink-muted">
                This task is closed ({TASK_STATE_LABELS[task.state].toLowerCase()}). Start a new task to continue.
              </p>
            ) : (
              <>
                <MessageComposer taskId={task.id} />
                <p className="mt-2 text-center text-xs text-ink-subtle">
                  {ai
                    ? "SwaDe's assistant (AI) replies here. It can't contact providers or book anything yet."
                    : "Details you add are saved on this task. SwaDe's assistant will reply once it's switched on."}
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      <aside className="hidden border-l border-line bg-surface-muted/30 p-6 xl:block" aria-label="Task details">
        <div className="sticky top-6">
          <TaskDetails detail={detail} ai={ai} />
        </div>
      </aside>
    </div>
  );
}

const EVENT_LABELS: Record<string, string> = {
  task_created: "Request saved",
  task_cancelled: "Cancelled by you",
  assistant_turn: "Updated by SwaDe's assistant",
  classification_started: "Reviewed",
  request_unsupported: "Marked as not supported",
};

function eventLabel(e: EventRow): string {
  return EVENT_LABELS[e.type] ?? (e.to_state ? TASK_STATE_LABELS[e.to_state] : e.type);
}

const REQ_LABELS: Record<keyof ExtractedRequirements, string> = {
  location: "Where",
  timing: "When",
  budget_inr: "Budget",
  scope: "What's needed",
  pickup_address: "Pickup",
  drop_address: "Drop",
  quantity: "Options wanted",
};

function TaskDetails({ detail, ai }: { detail: TaskDetail; ai: boolean }) {
  const { task, events } = detail;
  const validIntent = INTENTS.includes(task.intent as Intent) ? (task.intent as Intent) : null;
  const intent = validIntent ? INTENT_LABELS[validIntent] : null;
  const req = extractedRequirementsSchema.safeParse(task.requirements);
  const known = req.success
    ? (Object.entries(req.data) as [keyof ExtractedRequirements, string | number | null][]).filter(([, v]) => v !== null)
    : [];
  const missing = req.success && validIntent ? missingFields(validIntent, req.data) : [];
  const canCancel = checkTransition(task.state, "CANCELLED", { actor: "user" }).ok;
  return (
    <div className="space-y-6 text-sm">
      <dl className="space-y-3">
        <div>
          <dt className="text-xs font-medium tracking-wide text-ink-subtle uppercase">Status</dt>
          <dd className="mt-1">
            <StateBadge state={task.state} />
          </dd>
        </div>
        {intent ? (
          <div>
            <dt className="text-xs font-medium tracking-wide text-ink-subtle uppercase">Type</dt>
            <dd className="mt-1 text-ink">{intent}</dd>
          </div>
        ) : null}
        <div>
          <dt className="text-xs font-medium tracking-wide text-ink-subtle uppercase">How it&apos;s handled</dt>
          <dd className="mt-1 text-ink-muted">
            {ai
              ? "SwaDe's assistant (AI) is collecting the details. No provider has been contacted. SwaDe doesn't act on tasks yet during early access."
              : "Saved and tracked. No provider has been contacted. SwaDe doesn't act on tasks yet during early access."}
          </dd>
        </div>
        {req.success ? (
          <div>
            <dt className="text-xs font-medium tracking-wide text-ink-subtle uppercase">What SwaDe knows</dt>
            <dd className="mt-1">
              {known.length ? (
                <ul className="space-y-1">
                  {known.map(([k, v]) => (
                    <li key={k} className="text-ink">
                      <span className="text-ink-subtle">{REQ_LABELS[k]}:</span>{" "}
                      {k === "budget_inr" ? `up to ₹${Number(v).toLocaleString("en-IN")}` : String(v)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-ink-muted">Nothing confirmed yet.</p>
              )}
              {task.requirements_complete ? (
                <p className="mt-2 text-accent-ink">All the details SwaDe needs are in.</p>
              ) : missing.length ? (
                <p className="mt-2 text-ink-muted">Still needed: {missing.map((f) => FIELD_LABELS[f].toLowerCase()).join("; ")}.</p>
              ) : null}
            </dd>
          </div>
        ) : null}
        <div>
          <dt className="text-xs font-medium tracking-wide text-ink-subtle uppercase">Created</dt>
          <dd className="mt-1 text-ink">
            <LocalTime iso={task.created_at} />
          </dd>
        </div>
      </dl>

      <section aria-label="Timeline">
        <h2 className="text-xs font-medium tracking-wide text-ink-subtle uppercase">Timeline</h2>
        <ol className="mt-2 space-y-2 border-l border-line-strong pl-4">
          {events.map((e) => (
            <li key={e.id} className="relative">
              <span aria-hidden className="absolute top-1.5 -left-[1.3rem] size-2 rounded-full bg-accent" />
              <p className="text-ink">{eventLabel(e)}</p>
              <p className="text-xs text-ink-subtle">
                <LocalTime iso={e.created_at} />
              </p>
            </li>
          ))}
        </ol>
      </section>

      {canCancel ? <CancelTask taskId={task.id} /> : null}
    </div>
  );
}

function TaskSkeleton() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-8" aria-busy="true">
      <div className="h-7 w-1/2 animate-pulse rounded-lg bg-surface-muted" />
      <div className="ml-auto h-16 w-2/3 animate-pulse rounded-2xl bg-surface-muted" />
      <div className="h-40 w-5/6 animate-pulse rounded-2xl bg-surface-muted" />
    </div>
  );
}
