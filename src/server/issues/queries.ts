import "server-only";
import { categoriesFor, isIssueOpen, reportWindowOpen, type IssueCategory } from "@/domain/issues/issues";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { myProviderIds } from "@/server/quotes/inbox";
import { evidenceFor } from "./evidence";
import { partyRoleFor } from "./service";

/**
 * Party-side reads (customer or provider), with the user's own session: RLS
 * returns only party-visible messages and public events, and column grants
 * hide customer ids and staff identities. Evidence URLs are signed only after
 * the access check.
 */

export async function partyIssueView(issueId: string) {
  const access = await partyRoleFor(issueId);
  if (!access) return null;
  const supabase = await createSupabaseServerClient();
  const [{ data: messages }, { data: events }, evidence, { data: booking }, { data: task }] = await Promise.all([
    supabase.from("issue_messages").select("id, author_role, body, created_at").eq("issue_id", issueId).order("created_at"),
    supabase.from("issue_events").select("id, actor_role, type, data, created_at").eq("issue_id", issueId).order("created_at"),
    evidenceFor(issueId, "party"),
    access.issue.booking_id
      ? supabase.from("bookings").select("id, status, scheduled_for").eq("id", access.issue.booking_id).maybeSingle()
      : Promise.resolve({ data: null }),
    access.role === "customer" ? supabase.from("tasks").select("id, title").eq("id", access.issue.task_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  return { ...access, messages: messages ?? [], events: events ?? [], evidence, booking, task };
}

export interface IssueSummary {
  id: string;
  summary: string;
  status: string;
  category: IssueCategory;
  booking_id: string | null;
  reporter_role: string;
  created_at: string;
}

export async function issuesForTask(taskId: string): Promise<IssueSummary[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("issues")
    .select("id, summary, status, category, booking_id, reporter_role, created_at")
    .eq("task_id", taskId)
    .order("created_at", { ascending: false });
  return error ? [] : ((data ?? []) as IssueSummary[]); // before the migration: none
}

export async function issuesForBookings(bookingIds: string[]): Promise<IssueSummary[]> {
  if (bookingIds.length === 0) return [];
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("issues")
    .select("id, summary, status, category, booking_id, reporter_role, created_at")
    .in("booking_id", bookingIds)
    .order("created_at", { ascending: false });
  return error ? [] : ((data ?? []) as IssueSummary[]);
}

/** What the report form may offer, after checking the user may report on this task / booking. */
export async function reportContext(as: "customer" | "provider", taskId: string | null, bookingId: string | null) {
  const supabase = await createSupabaseServerClient();
  if (as === "provider") {
    if (!bookingId) return null;
    const ids = await myProviderIds();
    if (ids.length === 0) return null;
    const { data: b } = await supabase.from("bookings").select("id, provider_name, status").eq("id", bookingId).in("provider_id", ids).maybeSingle();
    if (!b || b.status === "requested") return null;
    const { data: open } = await supabase.from("issues").select("id, status, reporter_role").eq("booking_id", b.id);
    const existing = (open ?? []).find((i) => i.reporter_role === "provider" && isIssueOpen(i.status));
    return { as, taskId: null, bookingId: b.id, title: `Booking with ${b.provider_name}`, categories: categoriesFor("provider", true), existingId: existing?.id ?? null, windowOpen: true };
  }
  if (!taskId) return null;
  const { data: task } = await supabase.from("tasks").select("id, title").eq("id", taskId).maybeSingle();
  if (!task) return null;
  let booking: { id: string; provider_name: string; status: string; completed_at: string | null } | null = null;
  if (bookingId) {
    const { data: b } = await supabase.from("bookings").select("id, provider_name, status, completed_at").eq("id", bookingId).eq("task_id", taskId).maybeSingle();
    if (!b) return null;
    booking = b;
  }
  const { data: open } = booking ? await supabase.from("issues").select("id, status, reporter_role").eq("booking_id", booking.id) : { data: [] };
  const existing = (open ?? []).find((i) => i.reporter_role === "customer" && isIssueOpen(i.status));
  return {
    as,
    taskId: task.id,
    bookingId: booking?.id ?? null,
    title: booking ? `Booking with ${booking.provider_name}` : task.title,
    categories: categoriesFor("customer", Boolean(booking)),
    existingId: existing?.id ?? null,
    windowOpen: booking?.status === "completed" ? reportWindowOpen(booking.completed_at) : true,
  };
}
