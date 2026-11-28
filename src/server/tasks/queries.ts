import "server-only";
import { cache } from "react";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";

/** Reads always use the user's RLS-scoped client. */

export type TaskRow = Database["public"]["Tables"]["tasks"]["Row"];
export type TaskListItem = Pick<TaskRow, "id" | "title" | "state" | "updated_at" | "created_at">;
export type MessageRow = Database["public"]["Tables"]["task_messages"]["Row"];
export type EventRow = Database["public"]["Tables"]["task_events"]["Row"];
export type PlanRow = Database["public"]["Tables"]["task_plans"]["Row"];
export type StepRow = Database["public"]["Tables"]["task_steps"]["Row"];
export type ApprovalRow = Database["public"]["Tables"]["task_approvals"]["Row"];

const uuid = z.uuid();

export const listMyTasks = cache(async (): Promise<TaskListItem[]> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("tasks")
    .select("id, title, state, updated_at, created_at")
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(`listMyTasks failed: ${error.code}`);
  return data;
});

export interface TaskDetail {
  task: TaskRow;
  messages: MessageRow[];
  events: EventRow[];
  plan: (PlanRow & { steps: StepRow[] }) | null;
  approvals: ApprovalRow[];
  /** The user asked SwaDe to find providers for this task. */
  demandRequested: boolean;
  /** Phase 8: requests sent to providers and their quotes (granted columns only). */
  quoteRequests: QuoteRequestRow[];
  quotations: QuotationRow[];
  bookings: BookingRow[];
}

export type QuoteRequestRow = Pick<
  Database["public"]["Tables"]["quote_requests"]["Row"],
  "id" | "provider_id" | "provider_name" | "channel" | "status" | "sent_at" | "responded_at" | "decline_reason" | "expires_at" | "created_at"
>;
export type QuotationRow = Omit<Database["public"]["Tables"]["quotations"]["Row"], "user_id" | "recorded_by" | "source_note">;
/** Customer-visible booking columns (no contact details, staff notes or customer id). */
export type BookingRow = Omit<
  Database["public"]["Tables"]["bookings"]["Row"],
  "user_id" | "approval_id" | "contact_name" | "contact_phone" | "service_address" | "sent_by" | "contact_note"
>;

export const BOOKING_COLUMNS =
  "id, task_id, quotation_id, provider_id, provider_name, channel, status, price_type, approved_amount_minor, visit_charge_minor, preferred_time, scheduled_for, provider_note, decline_reason, proposed_for, proposed_note, cancelled_by, cancel_reason, final_amount_minor, provider_done_at, expires_at, confirmed_at, started_at, completed_at, cancelled_at, responded_at, created_at";

const QUOTATION_COLUMNS =
  "id, request_id, task_id, provider_id, provider_name, price_type, amount_minor, visit_charge_minor, scope, materials, timing, exclusions, warranty, valid_until, notes, source, created_at";

/** Returns null for malformed ids, missing tasks and other users' tasks (RLS). */
export const getMyTask = cache(async (taskId: string): Promise<TaskDetail | null> => {
  if (!uuid.safeParse(taskId).success) return null;
  const supabase = await createSupabaseServerClient();
  const { data: task, error } = await supabase.from("tasks").select("*").eq("id", taskId).maybeSingle();
  if (error) throw new Error(`getMyTask failed: ${error.code}`);
  if (!task) return null;
  const [messages, events, plan, approvals, demand, requests, quotes, bookings] = await Promise.all([
    supabase.from("task_messages").select("*").eq("task_id", taskId).order("created_at").limit(300),
    supabase.from("task_events").select("*").eq("task_id", taskId).order("created_at").limit(300),
    supabase.from("task_plans").select("*").eq("task_id", taskId).eq("status", "active").maybeSingle(),
    supabase.from("task_approvals").select("*").eq("task_id", taskId).order("created_at", { ascending: false }).limit(50),
    supabase.from("service_demand").select("id").eq("task_id", taskId).maybeSingle(),
    supabase
      .from("quote_requests")
      .select("id, provider_id, provider_name, channel, status, sent_at, responded_at, decline_reason, expires_at, created_at")
      .eq("task_id", taskId)
      .order("created_at"),
    supabase.from("quotations").select(QUOTATION_COLUMNS).eq("task_id", taskId).order("created_at"),
    supabase.from("bookings").select(BOOKING_COLUMNS).eq("task_id", taskId).order("created_at", { ascending: false }),
  ]);
  if (messages.error || events.error) throw new Error("getMyTask related rows failed");
  // PGRST205: plans table not migrated yet. Show the task without a plan rather than failing.
  if (plan.error && plan.error.code !== "PGRST205") throw new Error("getMyTask plan failed");
  if (plan.error) console.warn("[tasks] task_plans table missing: apply 20261128190000_task_plans.sql");
  let activePlan: TaskDetail["plan"] = null;
  if (plan.data) {
    const { data: steps, error } = await supabase.from("task_steps").select("*").eq("plan_id", plan.data.id).order("position");
    if (error) throw new Error("getMyTask steps failed");
    activePlan = { ...plan.data, steps };
  }
  // PGRST205: approvals table not migrated yet → treat as none.
  if (approvals.error && approvals.error.code !== "PGRST205") throw new Error("getMyTask approvals failed");
  return {
    task,
    messages: messages.data,
    events: events.data,
    plan: activePlan,
    approvals: approvals.data ?? [],
    demandRequested: Boolean(demand.data),
    // PGRST205 before the quotations migration: none.
    quoteRequests: requests.data ?? [],
    quotations: (quotes.data ?? []) as QuotationRow[],
    // PGRST205 before the bookings migration: none.
    bookings: (bookings.data ?? []) as BookingRow[],
  };
});
