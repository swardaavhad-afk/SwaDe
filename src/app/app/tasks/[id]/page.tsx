import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LocationPicker, type AreaOption } from "@/components/geo/location-picker";
import { CancelTask } from "@/components/workspace/cancel-task";
import { ClearDraftOnMount } from "@/components/workspace/clear-draft";
import { LocalTime } from "@/components/workspace/local-time";
import { MessageComposer } from "@/components/workspace/message-composer";
import { PlanView } from "@/components/workspace/plan-view";
import { RequirementsForm, type RequirementKey } from "@/components/workspace/requirements-form";
import { StateBadge } from "@/components/workspace/state-badge";
import { Thread } from "@/components/workspace/thread";
import { missingFields } from "@/domain/ai/turn-outcome";
import { extractedRequirementsSchema, type ExtractedRequirements } from "@/domain/ai/turn-schema";
import { FIELD_LABELS, INTENT_LABELS, INTENT_REQUIREMENTS, INTENTS, type Intent, type RequiredField } from "@/domain/intents/catalog";
import { isPlannable } from "@/domain/plans/templates";
import { checkTransition } from "@/domain/tasks/state-machine";
import { TASK_STATE_LABELS, TERMINAL_STATES } from "@/domain/tasks/states";
import { isAiAvailable } from "@/server/ai/registry";
import { listAreas, listCategories } from "@/server/catalog/service";
import { loadLiveAvailability } from "@/server/geo/nearby";
import { planAlreadySent } from "@/server/quotes/rounds";
import { isActive as isBookingActive } from "@/domain/bookings/bookings";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { candidatesFrom } from "@/server/quotes/shortlist";
import { DEFAULT_MAX_RADIUS_KM } from "@/domain/geo/nearby";
import { MAX_PROVIDERS_PER_TASK, MAX_SHORTLIST, askMoreStatus } from "@/domain/quotes/quotes";
import type { CategoryDetails } from "@/domain/catalog/request-fields";
import { getMyTask, type EventRow, type TaskDetail } from "@/server/tasks/queries";
import { issuesForTask } from "@/server/issues/queries";
import { CATEGORY_LABELS, STATUS_LABELS, isIssueOpen } from "@/domain/issues/issues";
import Link from "next/link";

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
            <h1 className="min-w-0 flex-1 basis-full text-lg font-semibold tracking-[-0.01em] text-ink sm:basis-auto">{task.title}</h1>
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
          <div className="mx-auto max-w-3xl space-y-8">
            <WorkArea detail={detail} closed={closed} />
            <TaskIssues taskId={task.id} bookingId={detail.bookings[0]?.id ?? null} />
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

const FIELD_KEY: Record<RequiredField, RequirementKey> = {
  location: "location",
  timing: "timing",
  scope: "scope",
  pickup_address: "pickup_address",
  drop_address: "drop_address",
  budget: "budget_inr",
};

/** Which form fields a task type uses: its required fields, plus optional budget (and quote count for quotations). */
function formFieldsFor(intent: Intent): {
  fields: RequirementKey[];
  required: RequirementKey[];
} {
  const required = INTENT_REQUIREMENTS[intent].map((f) => FIELD_KEY[f]);
  const fields = [...required];
  if (!fields.includes("budget_inr")) fields.push("budget_inr");
  if (intent === "get_quotations") fields.push("quantity");
  return { fields, required };
}

/** Plan, or the short form for missing details, above the conversation. */
async function WorkArea({ detail, closed }: { detail: TaskDetail; closed: boolean }) {
  const { task, plan } = detail;
  const intent = INTENTS.includes(task.intent as Intent) ? (task.intent as Intent) : null;
  if (!isPlannable(intent)) return plan ? <PlanView plan={plan} approvals={detail.approvals} /> : null;
  // Services offered in the pilot, plus the task's current one even if it isn't offered.
  const catalog = await listCategories();
  const services = catalog.filter((c) => c.active || c.id === task.category).map((c) => ({ id: c.id, label: c.label, fields: c.fields }));
  const serviceProps = {
    services,
    service: task.category,
    details: (task.category_details ?? {}) as CategoryDetails,
  };

  // Service location (device / map pin / area), editable while the task is open.
  const LOCATION_EDITABLE = new Set(["CREATED", "UNDERSTANDING", "NEEDS_INFORMATION", "PLANNED"]);
  const areaRows = await listAreas();
  const areaOptions: AreaOption[] = areaRows
    .filter((a) => a.active && a.center_lat !== null && a.center_lng !== null)
    .map((a) => ({
      slug: a.slug,
      label: `${a.locality}, ${a.city}`,
      center: { lat: Number(a.center_lat), lng: Number(a.center_lng) },
    }));
  const location =
    !closed && LOCATION_EDITABLE.has(task.state) ? (
      <LocationPicker
        taskId={task.id}
        current={
          task.service_lat !== null && task.service_lng !== null ? { lat: Number(task.service_lat), lng: Number(task.service_lng) } : null
        }
        source={task.location_source}
        areas={areaOptions}
      />
    ) : null;

  const req = extractedRequirementsSchema.safeParse(task.requirements);
  const values = req.success ? req.data : {};
  const { fields, required } = formFieldsFor(intent);
  const missing = req.success ? missingFields(intent, req.data) : INTENT_REQUIREMENTS[intent];

  if (!closed && !task.requirements_complete && !plan) {
    return (
      <div className="space-y-3">
        {location}
        <section aria-labelledby="details-title" className="rounded-[1.25rem] bg-surface p-5 ring-1 ring-line sm:p-6">
          <h2 id="details-title" className="text-base font-semibold text-ink">
            Add the missing details
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            SwaDe needs {missing.map((f) => FIELD_LABELS[f].toLowerCase()).join("; ")} to plan this task.
          </p>
          <div className="mt-4">
            <RequirementsForm
              taskId={task.id}
              fields={fields}
              required={required}
              values={values}
              submitLabel="Save and plan"
              {...serviceProps}
            />
          </div>
        </section>
      </div>
    );
  }

  if (!plan) return null;
  // Stored search results are snapshots: read providers' current availability now.
  const live =
    task.category && task.service_lat !== null && task.service_lng !== null
      ? await loadLiveAvailability(
          task.category,
          { lat: Number(task.service_lat), lng: Number(task.service_lng) },
          task.search_radius_km !== null ? Number(task.search_radius_km) : DEFAULT_MAX_RADIUS_KM,
        )
      : null;
  return (
    <div className="space-y-3">
      {location}
      <PlanView
        plan={plan}
        approvals={detail.approvals}
        taskId={task.id}
        canSearchAgain={task.state === "PLANNED"}
        demandRequested={detail.demandRequested}
        live={live}
        quoteRequests={detail.quoteRequests}
        quotations={detail.quotations}
        shortlist={shortlistFor(detail, values)}
        askMore={askMoreFor(detail)}
        booking={bookingFor(detail)}
        choose={canChoose(detail) ? { taskId: task.id, defaultPhone: await myPhone() } : null}
      />
      {!closed && task.state === "PLANNED" ? (
        <details className="rounded-[1.25rem] bg-surface ring-1 ring-line">
          <summary className="cursor-pointer px-5 py-3 text-sm font-medium text-accent">Edit details</summary>
          <div className="px-5 pb-5">
            <p className="mb-4 text-sm text-ink-muted">Changing details updates the plan.</p>
            <RequirementsForm
              taskId={task.id}
              fields={fields}
              required={required}
              values={values}
              submitLabel="Save changes"
              {...serviceProps}
            />
          </div>
        </details>
      ) : null}
    </div>
  );
}

const EVENT_LABELS: Record<string, string> = {
  task_created: "Request saved",
  requirements_updated: "Details updated by you",
  plan_ready: "Plan ready",
  plan_updated: "Plan updated",
  approval_requested: "Approval requested",
  approval_granted: "Approved by you",
  approval_declined: "Declined by you",
  approval_expired: "Approval request expired",
  discovery_refreshed: "Searched the directory again",
  providers_requested: "You asked SwaDe to find providers",
  location_set: "Service location set by you",
  quote_requests_sent: "Requests sent to the providers you approved",
  quote_request_contacted: "A SwaDe team member contacted a provider",
  quote_received: "Quote received",
  quote_declined: "A provider declined",
  quotes_ready: "Quotes ready to compare",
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
  const canCancel = checkTransition(task.state, "CANCELLED", {
    actor: "user",
  }).ok;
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
              ? "SwaDe's assistant (AI) helps collect the details, then SwaDe builds a plan. No provider has been contacted. SwaDe doesn't act on tasks yet during early access."
              : "Saved and tracked. Once the details are in, SwaDe builds a plan. No provider has been contacted. SwaDe doesn't act on tasks yet during early access."}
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

/** Providers the customer can pick to ask for quotes: only while the plan is open and can send requests. */
function shortlistFor(detail: TaskDetail, values: Partial<ExtractedRequirements>) {
  const plan = detail.plan;
  if (!plan || detail.task.state !== "PLANNED") return null;
  const send = plan.steps.find((s) => s.kind === "send_requests");
  const find = plan.steps.find((s) => s.kind === "find_providers" && s.status === "done");
  if (!send || send.availability !== "available" || !find) return null;
  // Earlier rounds: providers already asked aren't offered again, and the per-task cap applies.
  const asked = new Set(detail.quoteRequests.map((r) => r.provider_id));
  const found = candidatesFrom(find.result);
  const candidates = found.filter((c) => !asked.has(c.id));
  const max = Math.max(0, Math.min(MAX_SHORTLIST, MAX_PROVIDERS_PER_TASK - detail.quoteRequests.length));
  return { candidates: max > 0 ? candidates : [], hasBudget: Boolean(values.budget_inr), max, alreadyAsked: found.length - candidates.length };
}

/** The latest booking, and earlier ones that ended (declined, cancelled, expired). */
function bookingFor(detail: TaskDetail) {
  const [current, ...earlier] = detail.bookings; // newest first
  return current ? { current, earlier } : null;
}

/** The customer can choose a quote now: quotes in, the plan's booking steps open, no booking under way. */
function canChoose(detail: TaskDetail): boolean {
  const { state } = detail.task;
  if (state !== "OPTIONS_READY" && state !== "WAITING_FOR_PROVIDER") return false;
  if (detail.quotations.length === 0 || !detail.plan) return false;
  if (detail.bookings.some((b) => isBookingActive({ status: b.status, expiresAt: b.expires_at }))) return false;
  const gate = detail.plan.steps.find((s) => s.kind === "approve" && s.action_kind === "confirm_paid_booking");
  const book = detail.plan.steps.find((s) => s.kind === "book");
  if (!gate || !book || book.availability !== "available") return false;
  // Steps are open, or the last request expired unanswered (they reopen when the customer chooses again).
  const latest = detail.bookings[0];
  const expiredRequest = latest?.status === "requested";
  return (gate.status === "pending" && book.status === "pending") || expiredRequest;
}

/** The customer's saved mobile number, to prefill the booking form (their own profile, RLS). */
async function myPhone(): Promise<string> {
  const supabase = await createSupabaseServerClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return "";
  const { data } = await supabase.from("profiles").select("phone").eq("id", auth.user.id).maybeSingle();
  return data?.phone ?? "";
}

/** Another round of requests is possible once the current one has finished. */
function askMoreFor(detail: TaskDetail): { remaining: number } | null {
  const { state } = detail.task;
  const sent = detail.plan ? planAlreadySent(detail.plan.steps) : false;
  // PLANNED + a plan that already sent = an interrupted earlier attempt: offer a retry.
  if (!sent || (state !== "WAITING_FOR_PROVIDER" && state !== "OPTIONS_READY" && state !== "PLANNED")) return null;
  if (detail.bookings.some((b) => isBookingActive({ status: b.status, expiresAt: b.expires_at }))) return null;
  const status = askMoreStatus(detail.quoteRequests.map((r) => ({ status: r.status, expiresAt: r.expires_at })));
  return status.ok ? { remaining: status.remaining } : null;
}

/** Problems reported on this task (customer view) and the way to report one. */
async function TaskIssues({ taskId, bookingId }: { taskId: string; bookingId: string | null }) {
  const issues = await issuesForTask(taskId); // RLS: the customer's own
  return (
    <section aria-labelledby="issues-title" className="rounded-[1.25rem] bg-surface p-5 ring-1 ring-line sm:p-6" data-testid="task-issues">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="issues-title" className="text-base font-semibold text-ink">
          Problems
        </h2>
        <Link
          href={`/app/issues/new?task=${taskId}${bookingId ? `&booking=${bookingId}` : ""}`}
          className="text-sm font-medium text-accent hover:underline"
        >
          Report a problem
        </Link>
      </div>
      {issues.length === 0 ? (
        <p className="mt-1 text-sm text-ink-muted">If something went wrong with a provider or a booking, tell SwaDe here. The team reviews every report.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {issues.map((i) => (
            <li key={i.id}>
              <Link href={`/app/issues/${i.id}`} className="block rounded-xl bg-paper p-3 ring-1 ring-line hover:bg-surface-muted" data-testid="task-issue">
                <span className="text-sm font-medium text-ink">{i.summary}</span>
                <span className="block text-xs text-ink-subtle">
                  {CATEGORY_LABELS[i.category]} · {STATUS_LABELS[i.status as keyof typeof STATUS_LABELS]}
                  {isIssueOpen(i.status as Parameters<typeof isIssueOpen>[0]) ? "" : " ✓"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
