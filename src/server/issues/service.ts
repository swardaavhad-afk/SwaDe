import "server-only";
import { redactForAi } from "@/domain/ai/redact";
import {
  CATEGORY_LABELS,
  categoriesFor,
  defaultSeverity,
  isIssueOpen,
  LIMITS,
  reportWindowOpen,
  slaDueAt,
  type IssueStatus,
  type ReportInput,
} from "@/domain/issues/issues";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { notify, notifyProviderSide, staffIds } from "@/server/notifications/notify";
import { myProviderIds } from "@/server/quotes/inbox";
import { systemWriter } from "@/server/system/admin-client";
import { readFiles, storeEvidence, type EvidenceItem } from "./evidence";

/**
 * Issues from the parties' side: report, reply, add evidence, withdraw.
 * Every entry point authorises the user with their own RLS session first
 * (customer owns the task / provider owns the booked business), then writes
 * through the system writer. Messages between the parties are redacted of
 * contact details and ID numbers: contact is shared only through a confirmed
 * booking, never through an issue.
 */

export type IssueResult<T = object> = ({ ok: true } & T) | { ok: false; message: string };
export type PartyRole = "customer" | "provider";

const fail = (message: string) => ({ ok: false as const, message });

/** The signed-in user's role on an issue, checked with their own session (RLS). null = no access. */
export async function partyRoleFor(issueId: string): Promise<{ role: PartyRole; issue: PartyIssue } | null> {
  const supabase = await createSupabaseServerClient();
  const { data: issue } = await supabase
    .from("issues")
    .select("id, task_id, booking_id, provider_id, provider_name, reporter_role, category, severity, status, summary, description, sla_due_at, first_response_at, escalated_at, resolved_at, closed_at, outcome, resolution_note, created_at, updated_at")
    .eq("id", issueId)
    .maybeSingle();
  if (!issue) return null;
  const { data: task } = await supabase.from("tasks").select("id").eq("id", issue.task_id).maybeSingle(); // owner only
  if (task) return { role: "customer", issue: issue as PartyIssue };
  const ids = await myProviderIds();
  if (issue.provider_id && ids.includes(issue.provider_id)) return { role: "provider", issue: issue as PartyIssue };
  return null;
}

export interface PartyIssue {
  id: string;
  task_id: string;
  booking_id: string | null;
  provider_id: string | null;
  provider_name: string | null;
  reporter_role: "customer" | "provider" | "staff";
  category: keyof typeof CATEGORY_LABELS;
  severity: "low" | "normal" | "high" | "urgent";
  status: IssueStatus;
  summary: string;
  description: string;
  sla_due_at: string;
  first_response_at: string | null;
  escalated_at: string | null;
  resolved_at: string | null;
  closed_at: string | null;
  outcome: string | null;
  resolution_note: string | null;
  created_at: string;
  updated_at: string;
}

async function recentReports(userId: string): Promise<number> {
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await systemWriter().from("issues").select("id", { count: "exact", head: true }).eq("reporter_user_id", userId).gte("created_at", since);
  return count ?? 0;
}

/** Report a problem. Customer: about their task (and its booking). Provider: about a booking with their business. */
export async function reportIssue(params: {
  userId: string;
  role: PartyRole;
  taskId: string | null;
  bookingId: string | null;
  input: ReportInput;
  files: File[];
}): Promise<IssueResult<{ issueId: string }>> {
  const { userId, role, input } = params;
  const supabase = await createSupabaseServerClient();
  const files = await readFiles(params.files);
  if (!files.ok) return fail(files.message);
  if ((await recentReports(userId)) >= LIMITS.reportsPerDay) {
    return fail("You've reported several problems today. Please contact SwaDe if this is urgent.");
  }

  let taskId: string;
  let booking: { id: string; provider_id: string | null; provider_name: string; status: string; channel: "provider_inbox" | "assisted"; completed_at: string | null } | null = null;
  let customerId: string;
  const admin = systemWriter();

  if (role === "customer") {
    if (!params.taskId) return fail("Choose the task this is about.");
    const { data: task } = await supabase.from("tasks").select("id").eq("id", params.taskId).maybeSingle(); // RLS: owner only
    if (!task) return fail("We couldn't find that task.");
    taskId = task.id;
    customerId = userId;
    if (params.bookingId) {
      const { data: b } = await supabase
        .from("bookings")
        .select("id, task_id, provider_id, provider_name, status, channel, completed_at")
        .eq("id", params.bookingId)
        .eq("task_id", taskId)
        .maybeSingle();
      if (!b) return fail("We couldn't find that booking.");
      booking = b;
      if (b.status === "completed" && !reportWindowOpen(b.completed_at)) {
        return fail("This booking was completed more than 14 days ago. Please contact SwaDe directly.");
      }
    }
  } else {
    if (!params.bookingId) return fail("Choose the booking this is about.");
    const ids = await myProviderIds();
    if (ids.length === 0) return fail("This account doesn't have a business on SwaDe.");
    const { data: b } = await supabase
      .from("bookings")
      .select("id, task_id, provider_id, provider_name, status, channel, completed_at")
      .eq("id", params.bookingId)
      .in("provider_id", ids)
      .maybeSingle(); // RLS: bookings addressed to them
    if (!b) return fail("We couldn't find that booking.");
    if (b.status === "requested") return fail("You can report a problem once you've answered the booking request.");
    booking = b;
    taskId = b.task_id;
    // System decision after authorisation: whose task it is (never shown to the provider).
    const { data: t } = await admin.from("tasks").select("user_id").eq("id", taskId).single();
    if (!t) return fail("We couldn't find that booking.");
    customerId = t.user_id;
  }

  if (!categoriesFor(role, Boolean(booking)).includes(input.category)) return fail("Choose one of the listed problems.");
  const severity = defaultSeverity(input.category);
  const { data: issue, error } = await admin
    .from("issues")
    .insert({
      task_id: taskId,
      booking_id: booking?.id ?? null,
      customer_user_id: customerId,
      provider_id: booking?.provider_id ?? null,
      provider_name: booking?.provider_name ?? null,
      reporter_user_id: userId,
      reporter_role: role,
      category: input.category,
      severity,
      // Both parties see the report: strip contact details and ID numbers.
      summary: redactForAi(input.summary),
      description: redactForAi(input.description),
      sla_due_at: slaDueAt(severity),
    })
    .select("id")
    .single();
  if (error || !issue) {
    if (error?.code === "23505") return fail("There's already an open report about this booking. Add to it instead.");
    console.error("[issues] insert failed", error?.code);
    return fail("Couldn't save the report. Please try again.");
  }
  await admin.from("issue_events").insert({
    issue_id: issue.id,
    actor_user_id: userId,
    actor_role: role,
    type: "reported",
    public: true,
    data: { category: input.category, severity },
  });
  await admin.from("task_events").insert({
    task_id: taskId,
    user_id: customerId,
    type: "issue_reported",
    actor: role === "customer" ? "user" : "provider",
    data: { issue_id: issue.id, category: input.category },
  });
  if (files.items.length) await storeEvidence(issue.id, { userId, role }, files.items, input.shareEvidence ? "parties" : "staff");

  // Tell the SwaDe team, and the other party (job-level facts only).
  const label = CATEGORY_LABELS[input.category];
  const staff = await staffIds();
  await notify(
    staff.map((s) => ({
      userId: s,
      kind: "issue_reported",
      title: `${severity === "urgent" ? "URGENT: " : ""}New issue: ${label}`,
      body: `Reported by the ${role}. First response due within ${severity === "urgent" ? "2" : severity === "high" ? "8" : "24"} hours.`,
      link: `/ops/issues/${issue.id}`,
    })),
  );
  if (role === "customer" && booking) {
    await notifyProviderSide(booking.provider_id, booking.channel, {
      kind: "issue_reported",
      title: "A customer reported a problem with a booking",
      body: `${label}. The SwaDe team will review it with you.`,
    }, { provider: `/app/issues/${issue.id}`, staff: `/ops/issues/${issue.id}` });
  } else if (role === "provider") {
    await notify([
      {
        userId: customerId,
        kind: "issue_reported",
        title: `${booking?.provider_name ?? "The provider"} reported a problem with your booking`,
        body: `${label}. The SwaDe team will review it with you.`,
        link: `/app/issues/${issue.id}`,
        taskId,
      },
    ]);
  }
  return { ok: true, issueId: issue.id };
}

/** A message from a party, visible to the other party and the SwaDe team (redacted). */
export async function addPartyMessage(issueId: string, userId: string, body: string, files: File[] = [], shareFiles = true): Promise<IssueResult> {
  const access = await partyRoleFor(issueId);
  if (!access) return fail("We couldn't find that issue.");
  const { role, issue } = access;
  if (!isIssueOpen(issue.status)) return fail("This issue is closed. Report a new problem if something else went wrong.");
  const read = await readFiles(files);
  if (!read.ok) return fail(read.message);
  const admin = systemWriter();
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await admin.from("issue_messages").select("id", { count: "exact", head: true }).eq("author_user_id", userId).gte("created_at", since);
  if ((count ?? 0) >= LIMITS.messagesPerHour) return fail("You've sent a lot of messages in the last hour. Please wait a little.");
  if (body.trim()) {
    const { error } = await admin
      .from("issue_messages")
      .insert({ issue_id: issueId, author_user_id: userId, author_role: role, visibility: "parties", body: redactForAi(body) });
    if (error) return fail("Couldn't send the message.");
  }
  if (read.items.length) {
    const r = await storeEvidence(issueId, { userId, role }, read.items as EvidenceItem[], shareFiles ? "parties" : "staff");
    if (!r.ok) return fail(r.message);
  }
  // The awaited party replied: back to the team.
  const awaited = role === "customer" ? "awaiting_customer" : "awaiting_provider";
  if (issue.status === awaited) {
    await admin.from("issues").update({ status: "under_review" }).eq("id", issueId).eq("status", awaited);
    await admin.from("issue_events").insert({ issue_id: issueId, actor_user_id: null, actor_role: "system", type: "status_changed", public: true, data: { from: awaited, to: "under_review", reason: `${role}_replied` } });
  }
  await notifyAboutPartyActivity(issueId, role, "replied");
  return { ok: true };
}

/** The reporter withdraws their report while it's open. */
export async function withdrawIssue(issueId: string, userId: string, note: string | null): Promise<IssueResult> {
  const access = await partyRoleFor(issueId);
  if (!access) return fail("We couldn't find that issue.");
  const { role, issue } = access;
  if (issue.reporter_role !== role) return fail("Only the person who reported it can withdraw it.");
  if (!isIssueOpen(issue.status) || issue.status === "escalated") return fail("This issue can't be withdrawn now. Message the SwaDe team instead.");
  const admin = systemWriter();
  const { data, error } = await admin
    .from("issues")
    .update({ status: "closed", outcome: "customer_withdrew", resolution_note: `Withdrawn by the ${role}.${note ? ` Note: ${redactForAi(note)}` : ""}`.slice(0, 1000) })
    .eq("id", issueId)
    .eq("status", issue.status)
    .select("id");
  if (error || !data?.length) return fail("This issue changed in the meantime. Refresh the page.");
  await admin.from("issue_events").insert({ issue_id: issueId, actor_user_id: userId, actor_role: role, type: "withdrawn", public: true, data: { from: issue.status } });
  await notifyAboutPartyActivity(issueId, role, "withdrew");
  return { ok: true };
}

/** Tell the assignee (or the whole team) and the other party. */
async function notifyAboutPartyActivity(issueId: string, role: PartyRole, what: "replied" | "withdrew") {
  const admin = systemWriter();
  const { data: i } = await admin.from("issues").select("assigned_to, customer_user_id, provider_id, booking_id, task_id, provider_name").eq("id", issueId).single();
  if (!i) return;
  const staff = i.assigned_to ? [i.assigned_to] : await staffIds();
  const verb = what === "replied" ? "replied on" : "withdrew";
  await notify(staff.map((s) => ({ userId: s, kind: `issue_${what}`, title: `The ${role} ${verb} an issue`, link: `/ops/issues/${issueId}` })));
  if (role === "provider") {
    await notify([{ userId: i.customer_user_id, kind: `issue_${what}`, title: `${i.provider_name ?? "The provider"} ${verb} the issue`, link: `/app/issues/${issueId}`, taskId: i.task_id }]);
  } else if (i.booking_id) {
    const { data: b } = await admin.from("bookings").select("channel").eq("id", i.booking_id).maybeSingle();
    if (b) {
      await notifyProviderSide(
        i.provider_id,
        b.channel,
        { kind: `issue_${what}`, title: `The customer ${verb} an issue about a booking` },
        { provider: `/app/issues/${issueId}`, staff: `/ops/issues/${issueId}` },
      );
    }
  }
}
