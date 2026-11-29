import "server-only";
import {
  canMoveIssue,
  CATEGORY_LABELS,
  isOverdue,
  OUTCOME_LABELS,
  SLA_HOURS,
  STATUS_LABELS,
  type IssueOutcome,
  type IssueSeverity,
  type IssueStatus,
} from "@/domain/issues/issues";
import type { Json } from "@/lib/supabase/database.types";
import { notify, notifyProviderSide } from "@/server/notifications/notify";
import { systemWriter } from "@/server/system/admin-client";
import { evidenceFor, readFiles, storeEvidence } from "./evidence";

/**
 * The SwaDe team's side of issues. Callers must have passed requireStaff().
 * Every action is recorded in issue_events with the staff member's id (the
 * audit trail); public events also appear on the parties' timeline. The
 * first public action by the team stops the SLA clock (first_response_at).
 *
 * Role rules: operators handle issues; resolving an escalated issue and
 * reopening a resolved one need an admin.
 */

export type Staff = { userId: string; role: "operator" | "admin" };
export type OpsResult = { ok: true } | { ok: false; message: string };
const fail = (message: string): OpsResult => ({ ok: false, message });

const ISSUE_COLUMNS =
  "id, task_id, booking_id, customer_user_id, provider_id, provider_name, reporter_user_id, reporter_role, category, severity, status, summary, description, assigned_to, sla_due_at, first_response_at, escalated_at, resolved_at, closed_at, outcome, resolution_note, created_at, updated_at";

async function load(issueId: string) {
  const { data } = await systemWriter().from("issues").select(ISSUE_COLUMNS).eq("id", issueId).maybeSingle();
  return data;
}
type IssueRow = NonNullable<Awaited<ReturnType<typeof load>>>;

async function audit(issueId: string, staff: Staff, type: string, isPublic: boolean, data: Record<string, unknown> = {}) {
  const { error } = await systemWriter()
    .from("issue_events")
    .insert({ issue_id: issueId, actor_user_id: staff.userId, actor_role: "staff", type, public: isPublic, data: { ...data, staff_role: staff.role } as Json });
  if (error) console.error("[issues] audit insert failed", error.code);
}

/** The team responded publicly for the first time: the SLA is met. */
async function markFirstResponse(i: IssueRow) {
  if (i.first_response_at) return;
  await systemWriter().from("issues").update({ first_response_at: new Date().toISOString() }).eq("id", i.id).is("first_response_at", null);
}

/** Tell both parties about something they can see. */
async function notifyParties(i: IssueRow, kind: string, title: string, body?: string, only?: "customer" | "provider") {
  if (only !== "provider") {
    await notify([{ userId: i.customer_user_id, kind, title, body, link: `/app/issues/${i.id}`, taskId: i.task_id }]);
  }
  if (only !== "customer" && i.booking_id) {
    const { data: b } = await systemWriter().from("bookings").select("channel").eq("id", i.booking_id).maybeSingle();
    if (b) {
      await notifyProviderSide(i.provider_id, b.channel, { kind, title, body }, { provider: `/app/issues/${i.id}`, staff: `/ops/issues/${i.id}` });
    }
  }
}

async function setStatus(i: IssueRow, to: IssueStatus, patch: Record<string, unknown> = {}): Promise<boolean> {
  if (!canMoveIssue(i.status, to)) return false;
  const { data, error } = await systemWriter()
    .from("issues")
    .update({ status: to, ...patch })
    .eq("id", i.id)
    .eq("status", i.status)
    .select("id");
  if (error) console.error("[issues] status update refused", error.code);
  return !error && Boolean(data?.length);
}

// ------------------------------------------------------------ reads

export type QueueFilter = "open" | "mine" | "overdue" | "escalated" | "unassigned" | "resolved";

export interface QueueItem {
  id: string;
  summary: string;
  category: string;
  severity: IssueSeverity;
  status: IssueStatus;
  reporterRole: string;
  providerName: string | null;
  assignee: string | null;
  slaDueAt: string;
  overdue: boolean;
  createdAt: string;
}

const SEVERITY_RANK: Record<IssueSeverity, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

export async function issueQueue(staff: Staff, filter: QueueFilter): Promise<QueueItem[]> {
  const admin = systemWriter();
  let q = admin.from("issues").select(ISSUE_COLUMNS).order("created_at", { ascending: false }).limit(200);
  if (filter === "resolved") q = q.in("status", ["resolved", "closed"]);
  else q = q.not("status", "in", "(resolved,closed)");
  if (filter === "mine") q = q.eq("assigned_to", staff.userId);
  if (filter === "unassigned") q = q.is("assigned_to", null);
  if (filter === "escalated") q = q.eq("status", "escalated");
  const { data, error } = await q;
  if (error || !data) return []; // PGRST205 before the migration
  const now = new Date();
  let rows = data.map((i) => ({ i, overdue: isOverdue({ status: i.status, firstResponseAt: i.first_response_at, slaDueAt: i.sla_due_at }, now) }));
  if (filter === "overdue") rows = rows.filter((r) => r.overdue);
  const assignees = [...new Set(rows.map((r) => r.i.assigned_to).filter((v): v is string => Boolean(v)))];
  const { data: names } = assignees.length ? await admin.from("profiles").select("id, full_name").in("id", assignees) : { data: [] as { id: string; full_name: string }[] };
  const nameBy = new Map((names ?? []).map((n) => [n.id, n.full_name]));
  return rows
    .sort((a, b) =>
      filter === "resolved"
        ? 0
        : Number(b.overdue) - Number(a.overdue) || SEVERITY_RANK[a.i.severity] - SEVERITY_RANK[b.i.severity] || a.i.sla_due_at.localeCompare(b.i.sla_due_at),
    )
    .map(({ i, overdue }) => ({
      id: i.id,
      summary: i.summary,
      category: CATEGORY_LABELS[i.category],
      severity: i.severity,
      status: i.status,
      reporterRole: i.reporter_role,
      providerName: i.provider_name,
      assignee: i.assigned_to ? (nameBy.get(i.assigned_to) ?? "Team member") : null,
      slaDueAt: i.sla_due_at,
      overdue,
      createdAt: i.created_at,
    }));
}

export async function staffMembers(): Promise<{ id: string; name: string; role: string }[]> {
  const { data } = await systemWriter().from("profiles").select("id, full_name, role").in("role", ["operator", "admin"]).order("full_name").limit(100);
  return (data ?? []).map((p) => ({ id: p.id, name: p.full_name ?? "Team member", role: p.role }));
}

/** Everything the team needs on one issue, including internal notes, all evidence and the full audit trail. */
export async function issueDetail(issueId: string) {
  const i = await load(issueId);
  if (!i) return null;
  const admin = systemWriter();
  const [{ data: messages }, { data: events }, evidence, { data: task }, { data: booking }, { data: people }, { data: provider }] = await Promise.all([
    admin.from("issue_messages").select("id, author_user_id, author_role, visibility, body, created_at").eq("issue_id", issueId).order("created_at"),
    admin.from("issue_events").select("id, actor_user_id, actor_role, type, public, data, created_at").eq("issue_id", issueId).order("created_at"),
    evidenceFor(issueId, "staff"),
    admin.from("tasks").select("id, title, state, category").eq("id", i.task_id).maybeSingle(),
    i.booking_id
      ? admin.from("bookings").select("id, status, channel, scheduled_for, approved_amount_minor, price_type, final_amount_minor, cancelled_by").eq("id", i.booking_id).maybeSingle()
      : Promise.resolve({ data: null }),
    admin.from("profiles").select("id, full_name, role").in("id", [i.customer_user_id, i.assigned_to, i.reporter_user_id].filter((v): v is string => Boolean(v))),
    i.provider_id ? admin.from("providers").select("id, phone, contact_name").eq("id", i.provider_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const actorIds = [...new Set([...(messages ?? []).map((m) => m.author_user_id), ...(events ?? []).map((e) => e.actor_user_id)].filter((v): v is string => Boolean(v)))];
  const { data: actors } = actorIds.length ? await admin.from("profiles").select("id, full_name").in("id", actorIds) : { data: [] as { id: string; full_name: string }[] };
  const nameBy = new Map([...(people ?? []), ...(actors ?? [])].map((p) => [p.id, p.full_name]));
  return {
    issue: i,
    overdue: isOverdue({ status: i.status, firstResponseAt: i.first_response_at, slaDueAt: i.sla_due_at }),
    customerName: nameBy.get(i.customer_user_id) ?? null,
    assigneeName: i.assigned_to ? (nameBy.get(i.assigned_to) ?? null) : null,
    providerPhone: provider?.phone ?? null,
    providerContact: provider?.contact_name ?? null,
    task,
    booking,
    messages: (messages ?? []).map((m) => ({ ...m, author: m.author_user_id ? (nameBy.get(m.author_user_id) ?? null) : null })),
    events: (events ?? []).map((e) => ({ ...e, actor: e.actor_user_id ? (nameBy.get(e.actor_user_id) ?? null) : null })),
    evidence,
  };
}

// ------------------------------------------------------------ actions

export async function assignIssue(staff: Staff, issueId: string, assigneeId: string | null): Promise<OpsResult> {
  const i = await load(issueId);
  if (!i) return fail("Issue not found.");
  if (i.status === "closed") return fail("This issue is closed.");
  if (assigneeId) {
    const { data: p } = await systemWriter().from("profiles").select("role").eq("id", assigneeId).maybeSingle();
    if (!p || (p.role !== "operator" && p.role !== "admin")) return fail("Assign it to a SwaDe team member.");
  }
  const { error } = await systemWriter().from("issues").update({ assigned_to: assigneeId }).eq("id", issueId);
  if (error) return fail("Couldn't assign the issue.");
  await audit(issueId, staff, assigneeId ? "assigned" : "unassigned", false, { from: i.assigned_to, to: assigneeId });
  if (assigneeId && assigneeId !== staff.userId) {
    await notify([{ userId: assigneeId, kind: "issue_assigned", title: `Issue assigned to you: ${i.summary}`, link: `/ops/issues/${issueId}` }]);
  }
  return { ok: true };
}

export async function setIssueSeverity(staff: Staff, issueId: string, severity: IssueSeverity): Promise<OpsResult> {
  const i = await load(issueId);
  if (!i) return fail("Issue not found.");
  if (i.status === "closed") return fail("This issue is closed.");
  if (i.severity === severity) return { ok: true };
  // The SLA follows the new severity until the team has responded.
  const patch: { severity: IssueSeverity; sla_due_at?: string } = { severity };
  if (!i.first_response_at) patch.sla_due_at = new Date(new Date(i.created_at).getTime() + SLA_HOURS[severity] * 3600_000).toISOString();
  const { error } = await systemWriter().from("issues").update(patch).eq("id", issueId);
  if (error) return fail("Couldn't change the severity.");
  await audit(issueId, staff, "severity_changed", false, { from: i.severity, to: severity });
  return { ok: true };
}

/** Move to a working status (reviewing / waiting for one party). Public, notifies the parties. */
export async function setIssueStatus(staff: Staff, issueId: string, to: "under_review" | "awaiting_customer" | "awaiting_provider"): Promise<OpsResult> {
  const i = await load(issueId);
  if (!i) return fail("Issue not found.");
  if (to === "awaiting_provider" && !i.provider_id) return fail("There's no provider on this issue.");
  if (to === "under_review" && i.status === "resolved" && staff.role !== "admin") return fail("Only an admin can reopen a resolved issue.");
  if (!(await setStatus(i, to))) return fail(`It can't move from "${STATUS_LABELS[i.status]}" to "${STATUS_LABELS[to]}".`);
  await markFirstResponse(i);
  await audit(issueId, staff, i.status === "resolved" ? "reopened" : "status_changed", true, { from: i.status, to });
  const waitingOn = to === "awaiting_customer" ? "customer" : to === "awaiting_provider" ? "provider" : undefined;
  await notifyParties(
    i,
    "issue_status",
    waitingOn ? "The SwaDe team needs your reply on an issue" : i.status === "resolved" ? "An issue was reopened" : "The SwaDe team is reviewing an issue",
    STATUS_LABELS[to],
    waitingOn,
  );
  return { ok: true };
}

export async function escalateIssue(staff: Staff, issueId: string, note: string): Promise<OpsResult> {
  const i = await load(issueId);
  if (!i) return fail("Issue not found.");
  const severity: IssueSeverity = i.severity === "urgent" ? "urgent" : "high";
  if (!(await setStatus(i, "escalated", { severity }))) return fail(`An issue that is "${STATUS_LABELS[i.status]}" can't be escalated.`);
  await markFirstResponse(i);
  await systemWriter().from("issue_messages").insert({ issue_id: issueId, author_user_id: staff.userId, author_role: "staff", visibility: "internal", body: `Escalated: ${note}` });
  await audit(issueId, staff, "escalated", true, { from: i.status, severity });
  const { data: admins } = await systemWriter().from("profiles").select("id").eq("role", "admin").limit(20);
  await notify((admins ?? []).filter((a) => a.id !== staff.userId).map((a) => ({ userId: a.id, kind: "issue_escalated", title: `Escalated: ${i.summary}`, body: note, link: `/ops/issues/${issueId}` })));
  await notifyParties(i, "issue_status", "An issue was escalated to a senior SwaDe team member", STATUS_LABELS.escalated);
  return { ok: true };
}

/** A message from the team to both parties (shown on their timeline). */
export async function messageParties(staff: Staff, issueId: string, body: string, files: File[] = []): Promise<OpsResult> {
  const i = await load(issueId);
  if (!i) return fail("Issue not found.");
  if (i.status === "closed") return fail("This issue is closed.");
  const read = await readFiles(files);
  if (!read.ok) return fail(read.message);
  if (body.trim()) {
    const { error } = await systemWriter().from("issue_messages").insert({ issue_id: issueId, author_user_id: staff.userId, author_role: "staff", visibility: "parties", body });
    if (error) return fail("Couldn't send the message.");
  }
  if (read.items.length) {
    const r = await storeEvidence(issueId, { userId: staff.userId, role: "staff" }, read.items, "parties");
    if (!r.ok) return fail(r.message);
  }
  await markFirstResponse(i);
  await audit(issueId, staff, "messaged_parties", false);
  await notifyParties(i, "issue_message", "New message from the SwaDe team about an issue", body.slice(0, 200));
  return { ok: true };
}

/** A note only the team can see. */
export async function addInternalNote(staff: Staff, issueId: string, body: string, files: File[] = []): Promise<OpsResult> {
  const i = await load(issueId);
  if (!i) return fail("Issue not found.");
  const read = await readFiles(files);
  if (!read.ok) return fail(read.message);
  if (body.trim()) {
    const { error } = await systemWriter().from("issue_messages").insert({ issue_id: issueId, author_user_id: staff.userId, author_role: "staff", visibility: "internal", body });
    if (error) return fail("Couldn't save the note.");
  }
  if (read.items.length) {
    const r = await storeEvidence(issueId, { userId: staff.userId, role: "staff" }, read.items, "staff");
    if (!r.ok) return fail(r.message);
  }
  await audit(issueId, staff, "internal_note", false);
  return { ok: true };
}

/** Resolve with a stated outcome and an explanation both parties see. No money moves. */
export async function resolveIssue(staff: Staff, issueId: string, outcome: IssueOutcome, note: string): Promise<OpsResult> {
  const i = await load(issueId);
  if (!i) return fail("Issue not found.");
  if (i.status === "escalated" && staff.role !== "admin") return fail("Escalated issues are resolved by an admin.");
  if (!(await setStatus(i, "resolved", { outcome, resolution_note: note }))) return fail(`An issue that is "${STATUS_LABELS[i.status]}" can't be resolved.`);
  await markFirstResponse(i);
  await audit(issueId, staff, "resolved", true, { from: i.status, outcome });
  await notifyParties(i, "issue_resolved", "An issue was resolved", `${OUTCOME_LABELS[outcome]}. ${note}`.slice(0, 400));
  return { ok: true };
}

export async function closeIssue(staff: Staff, issueId: string): Promise<OpsResult> {
  const i = await load(issueId);
  if (!i) return fail("Issue not found.");
  if (i.status !== "resolved") return fail("Resolve the issue (with an outcome) before closing it.");
  if (!(await setStatus(i, "closed"))) return fail("Couldn't close the issue.");
  await audit(issueId, staff, "closed", true, { from: i.status });
  return { ok: true };
}
