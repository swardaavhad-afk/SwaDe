import "server-only";
import { missingFields } from "@/domain/ai/turn-outcome";
import { EMPTY_REQUIREMENTS, extractedRequirementsSchema, type ExtractedRequirements } from "@/domain/ai/turn-schema";
import { customerBookingLabel, formatIst, isActive as isBookingActive } from "@/domain/bookings/bookings";
import { INTENTS, type Intent, type RequiredField } from "@/domain/intents/catalog";
import { collectionSummary, compareQuotes } from "@/domain/quotes/quotes";
import { TASK_STATE_LABELS, TERMINAL_STATES, type TaskState } from "@/domain/tasks/states";
import { parseBudgetAnswer, questionFor, routeUtterance, speakable, type VoiceCommand, type VoiceLocale } from "@/domain/voice/voice";
import { isAiAvailable } from "@/server/ai/registry";
import { saveRequirements } from "@/server/tasks/requirements";
import { addUserMessage, createTask } from "@/server/tasks/service";
import { getMyTask, listMyTasks, type BookingRow, type TaskDetail } from "@/server/tasks/queries";
import { approvalToken, bookingToken } from "./confirm";

/**
 * Hey SwaDe voice turn. Orchestration only: every action goes through the
 * existing SwaDe services, with the signed-in user's RLS session —
 * createTask / addUserMessage (rules or AI read, safety checks, limits),
 * saveRequirements (the same path as the web form), the planner and the
 * audited execution engine, and the read queries. Consequential actions are
 * never executed here; they come back as a pending action that the user must
 * confirm through a separate, token-bound request.
 */

export interface TaskCard {
  id: string;
  title: string;
  state: TaskState;
  stateLabel: string;
}

export type PendingAction =
  | {
      kind: "approval";
      id: string;
      action: string;
      risk: "low" | "medium" | "high";
      summary: string;
      expiresAt: string;
      confirmToken: string;
      /** High-risk actions need an on-screen confirmation; a spoken "yes" is not enough. */
      spokenConfirmAllowed: boolean;
    }
  | { kind: "cancel_booking" | "accept_time"; bookingId: string; summary: string; confirmToken: string; spokenConfirmAllowed: false };

export interface VoiceReply {
  reply: string;
  command: VoiceCommand["kind"] | "answer";
  task: TaskCard | null;
  /** The detail the reply asked for; the app sends it back with the next utterance. */
  expectingField: RequiredField | null;
  pendingAction: PendingAction | null;
  /** A screen to open for steps that need a form or photos (picking providers, choosing a quote, reporting with evidence). */
  handoff: { label: string; path: string } | null;
}

const card = (d: TaskDetail): TaskCard => ({ id: d.task.id, title: d.task.title, state: d.task.state, stateLabel: TASK_STATE_LABELS[d.task.state] });

const reply = (r: Partial<VoiceReply> & { reply: string; command: VoiceReply["command"] }): VoiceReply => ({
  task: null,
  expectingField: null,
  pendingAction: null,
  handoff: null,
  ...r,
  reply: speakable(r.reply),
});

function requirementsOf(d: TaskDetail): ExtractedRequirements | null {
  const p = extractedRequirementsSchema.safeParse(d.task.requirements);
  return p.success ? p.data : null;
}

function missingFor(d: TaskDetail): RequiredField[] {
  const intent = INTENTS.includes(d.task.intent as Intent) ? (d.task.intent as Intent) : null;
  const req = requirementsOf(d);
  if (!intent || !req) return [];
  return missingFields(intent, req);
}

function pendingApproval(d: TaskDetail): PendingAction | null {
  const a = d.approvals.find((x) => x.status === "pending" && new Date(x.expires_at) > new Date());
  if (!a) return null;
  return {
    kind: "approval",
    id: a.id,
    action: a.action,
    risk: a.risk as "low" | "medium" | "high",
    summary: a.summary,
    expiresAt: a.expires_at,
    confirmToken: approvalToken(a),
    spokenConfirmAllowed: a.risk !== "high",
  };
}

function bookingLine(b: BookingRow): string {
  const label = customerBookingLabel({ status: b.status, channel: b.channel, expiresAt: b.expires_at, cancelledBy: b.cancelled_by });
  const when = b.scheduled_for ? ` The visit is ${formatIst(b.scheduled_for)}.` : "";
  const proposal = b.status === "confirmed" && b.proposed_for ? ` ${b.provider_name} asked to move it to ${formatIst(b.proposed_for)}.` : "";
  return `${b.provider_name}: ${label}.${when}${proposal}`;
}

function quotesLine(d: TaskDetail): string | null {
  if (d.quoteRequests.length === 0) return null;
  const summary = collectionSummary(
    d.quoteRequests.map((r) => ({ status: r.status, channel: r.channel, sentAt: r.sent_at, expiresAt: r.expires_at })),
    d.quotations.length,
  );
  const rows = compareQuotes(
    d.quotations.map((q) => ({
      id: q.id,
      providerName: q.provider_name,
      priceType: q.price_type,
      amountMinor: q.amount_minor === null ? null : Number(q.amount_minor),
      visitChargeMinor: q.visit_charge_minor === null ? null : Number(q.visit_charge_minor),
      scope: q.scope,
      materials: q.materials,
      timing: q.timing,
      exclusions: q.exclusions,
      warranty: q.warranty,
      validUntil: q.valid_until,
      notes: q.notes,
      source: q.source,
      createdAt: q.created_at,
    })),
  )
    .slice(0, 3)
    .map((q) => `${q.provider}, ${q.price.replace("₹", "rupees ")}`);
  return rows.length ? `${summary} Cheapest first: ${rows.join("; ")}.` : summary;
}

/** What to say about a task right now, from its real state. */
export function describeTask(d: TaskDetail): VoiceReply {
  const t = card(d);
  const approval = pendingApproval(d);
  const taskPath = `/app/tasks/${d.task.id}`;
  if (approval) {
    return reply({
      command: "status",
      task: t,
      pendingAction: approval,
      reply: `${approval.summary} ${approval.spokenConfirmAllowed ? "Say yes to confirm, or no to decline." : "Please confirm on screen."}`,
    });
  }
  switch (d.task.state) {
    case "CREATED":
    case "UNDERSTANDING":
    case "NEEDS_INFORMATION": {
      const missing = missingFor(d);
      if (missing.length) return reply({ command: "status", task: t, expectingField: missing[0]!, reply: questionFor(missing[0]!) });
      return reply({ command: "status", task: t, reply: "I've saved your request and I'm working out the plan." });
    }
    case "UNSUPPORTED":
      return reply({ command: "status", task: t, reply: "That isn't something SwaDe can help with yet, so I've closed this request." });
    case "PLANNED": {
      const find = d.plan?.steps.find((s) => s.kind === "find_providers");
      const note = find?.result && typeof find.result === "object" && !Array.isArray(find.result) ? (find.result as { note?: unknown }).note : null;
      const found = typeof note === "string" ? note : "I've made a plan.";
      const canPick = d.plan?.steps.some((s) => s.kind === "approve" && s.action_kind === "send_quotation_request" && s.status === "pending");
      return reply({
        command: "status",
        task: t,
        reply: `${found}${canPick ? " Open the task to choose which providers to ask for quotes. Nothing is sent without your approval." : ""}`,
        handoff: canPick ? { label: "Choose providers", path: taskPath } : null,
      });
    }
    case "WAITING_FOR_PROVIDER":
    case "OPTIONS_READY": {
      const active = d.bookings.find((b) => isBookingActive({ status: b.status, expiresAt: b.expires_at }));
      if (active) return reply({ command: "status", task: t, reply: bookingLine(active) });
      const q = quotesLine(d);
      return reply({
        command: "status",
        task: t,
        reply: q ?? "I'm waiting for replies from providers.",
        handoff: d.quotations.length ? { label: "Compare quotes", path: taskPath } : null,
      });
    }
    case "CONFIRMED":
    case "IN_PROGRESS": {
      const b = d.bookings[0];
      return reply({ command: "status", task: t, reply: b ? bookingLine(b) : `${t.title}: ${t.stateLabel}.` });
    }
    default:
      return reply({ command: "status", task: t, reply: `${t.title}: ${t.stateLabel}.` });
  }
}

/** The task a status question is most likely about: the most recently updated open one. */
async function latestOpenTask(): Promise<TaskDetail | null> {
  const tasks = await listMyTasks();
  const open = tasks.filter((x) => !TERMINAL_STATES.has(x.state)).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const pick = open[0] ?? [...tasks].sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
  return pick ? getMyTask(pick.id) : null;
}

async function withBookingTask(): Promise<{ d: TaskDetail; b: BookingRow } | null> {
  const tasks = await listMyTasks();
  for (const x of [...tasks].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 10)) {
    const d = await getMyTask(x.id);
    const b = d?.bookings.find((bk) => isBookingActive({ status: bk.status, expiresAt: bk.expires_at }));
    if (d && b) return { d, b };
  }
  return null;
}

export async function voiceTurn(
  userId: string,
  input: { text: string; taskId: string | null; expectingField: RequiredField | null; locale: VoiceLocale },
): Promise<VoiceReply> {
  const text = input.text.trim();

  // A reply to a question SwaDe asked about a task: the same path as typing it on that task.
  if (input.taskId && input.expectingField) {
    const d = await getMyTask(input.taskId); // RLS: only the user's own task
    // Never reinterpret an answer as a new request: an unknown (or someone else's) task is just not found.
    if (!d) return reply({ command: "answer", reply: "I couldn't find that request. Tell me again what you need." });
    if (["CREATED", "UNDERSTANDING", "NEEDS_INFORMATION"].includes(d.task.state)) {
      const saved = await addUserMessage(userId, d.task.id, text); // stored in the thread; runs the AI turn when AI is on
      if (!saved.ok) return reply({ command: "answer", task: card(d), reply: saved.message });
      if (!isAiAvailable()) {
        const field = input.expectingField;
        const r = await saveRequirements({
          userId,
          taskId: d.task.id,
          actor: "user",
          source: "form",
          next: (known) => {
            const base = known ?? requirementsOf(d) ?? EMPTY_REQUIREMENTS;
            if (field === "budget") {
              const b = parseBudgetAnswer(text);
              return { ...base, budget_inr: typeof b === "number" ? b : base.budget_inr };
            }
            const key = field === "pickup_address" ? "pickup_address" : field === "drop_address" ? "drop_address" : field;
            return { ...base, [key]: text.slice(0, 300) };
          },
        });
        if (!r.ok) return reply({ command: "answer", task: card(d), reply: r.message });
      }
      const after = await getMyTask(d.task.id);
      return after ? { ...describeTask(after), command: "answer" } : reply({ command: "answer", reply: "I saved that." });
    }
  }

  const cmd = routeUtterance(text, input.locale);
  switch (cmd.kind) {
    case "unclear":
      return reply({ command: "unclear", reply: "Sorry, I didn't catch that. Tell me what you need, for example: my tap is leaking." });
    case "help":
      return reply({
        command: "help",
        reply: "Tell me what you need, like: find an electrician near me, or my AC isn't cooling. You can also ask about your booking, your quotes, or report a problem.",
      });
    case "new_request": {
      const created = await createTask(userId, cmd.text); // shared engine: safety checks, limits, rules/AI read, planning
      if (!created.ok) return reply({ command: "new_request", reply: created.message });
      const d = await getMyTask(created.data.taskId);
      if (!d) return reply({ command: "new_request", reply: "I saved your request." });
      const r = describeTask(d);
      return { ...r, command: "new_request", reply: speakable(`I've saved your request as ${d.task.title}. ${r.reply}`) };
    }
    case "list": {
      const tasks = (await listMyTasks()).filter((x) => !TERMINAL_STATES.has(x.state)).slice(0, 3);
      if (tasks.length === 0) return reply({ command: "list", reply: "You don't have any open requests. Tell me what you need." });
      return reply({ command: "list", reply: `You have ${tasks.length} open request${tasks.length === 1 ? "" : "s"}: ${tasks.map((x) => `${x.title}, ${TASK_STATE_LABELS[x.state].toLowerCase()}`).join("; ")}.` });
    }
    case "status":
    case "quotes": {
      if (cmd.kind === "status" && cmd.about === "booking") {
        const wb = await withBookingTask();
        if (wb) return reply({ command: "status", task: card(wb.d), reply: bookingLine(wb.b) });
        const open = await latestOpenTask();
        if (!open) return reply({ command: "status", reply: "You don't have a booking or any open requests. Tell me what you need." });
        const r = describeTask(open);
        return { ...r, command: "status", reply: speakable(`You don't have a booking yet. ${open.task.title}: ${r.reply}`) };
      }
      const d = await latestOpenTask();
      if (!d) return reply({ command: cmd.kind, reply: "You don't have any requests yet. Tell me what you need." });
      if (cmd.kind === "quotes") {
        const q = quotesLine(d);
        return reply({
          command: "quotes",
          task: card(d),
          reply: q ?? `No quotes have been requested for ${d.task.title} yet.`,
          handoff: d.quotations.length ? { label: "Compare quotes", path: `/app/tasks/${d.task.id}` } : null,
        });
      }
      return { ...describeTask(d), command: "status" };
    }
    case "cancel": {
      const wb = await withBookingTask();
      if (!wb || (wb.b.status !== "requested" && wb.b.status !== "confirmed")) {
        return reply({ command: "cancel", reply: "You don't have a booking I can cancel. To cancel a request, open it and choose cancel." });
      }
      return reply({
        command: "cancel",
        task: card(wb.d),
        reply: `Cancel your booking with ${wb.b.provider_name}? It's free. Please confirm on screen.`,
        pendingAction: {
          kind: "cancel_booking",
          bookingId: wb.b.id,
          summary: `Cancel the booking with ${wb.b.provider_name}. Free of charge; they'll be told.`,
          confirmToken: bookingToken("cancel_booking", wb.b),
          spokenConfirmAllowed: false,
        },
      });
    }
    case "reschedule": {
      const wb = await withBookingTask();
      if (wb && wb.b.status === "confirmed" && wb.b.proposed_for) {
        return reply({
          command: "reschedule",
          task: card(wb.d),
          reply: `${wb.b.provider_name} proposed ${formatIst(wb.b.proposed_for)}. Please confirm on screen if you accept it.`,
          pendingAction: {
            kind: "accept_time",
            bookingId: wb.b.id,
            summary: `Move the visit with ${wb.b.provider_name} to ${formatIst(wb.b.proposed_for)}.`,
            confirmToken: bookingToken("accept_time", wb.b),
            spokenConfirmAllowed: false,
          },
        });
      }
      return reply({
        command: "reschedule",
        task: wb ? card(wb.d) : null,
        reply: wb
          ? `Right now only ${wb.b.provider_name} can propose a new time in SwaDe. You can ask them, or cancel for free and choose another provider.`
          : "You don't have a booking to reschedule.",
      });
    }
    case "report_problem": {
      const wb = await withBookingTask();
      const d = wb?.d ?? (await latestOpenTask());
      if (!d) return reply({ command: "report_problem", reply: "You don't have a request to report a problem about yet." });
      const booking = wb?.b ?? d.bookings[0];
      return reply({
        command: "report_problem",
        task: card(d),
        reply: "I'll open the problem report so you can describe what happened and add photos. The SwaDe team reviews every report.",
        handoff: { label: "Report a problem", path: `/app/issues/new?task=${d.task.id}${booking ? `&booking=${booking.id}` : ""}` },
      });
    }
  }
}

export { pendingApproval };
