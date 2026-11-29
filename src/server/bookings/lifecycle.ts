import "server-only";
import { formatIst, isRequestExpired, type BookingStatus } from "@/domain/bookings/bookings";
import { formatInr } from "@/domain/quotes/quotes";
import type { TaskActor } from "@/domain/tasks/states";
import type { Database } from "@/lib/supabase/database.types";
import { notify, notifyProviderSide } from "@/server/notifications/notify";
import { systemWriter } from "@/server/system/admin-client";
import { transitionPath, transitionTask } from "@/server/tasks/transitions";
import { reopenBookingSteps } from "./choose";

/**
 * Booking lifecycle after the request went out. Every change:
 * 1. is authorised by the caller first (provider owns the booking, staff via
 *    requireStaff, or the customer via their RLS read);
 * 2. updates the booking with a compare-and-set on its status (the database
 *    re-checks the allowed status changes, expiry and immutability);
 * 3. moves the task through checkTransition (transitionTask) and tells the
 *    customer plainly in the thread.
 */

export type LifecycleResult = { ok: true } | { ok: false; message: string };
export type ProviderSide = { kind: "provider"; userId: string } | { kind: "staff"; userId: string; note: string };

const fail = (message: string): LifecycleResult => ({ ok: false, message });

interface BookingRow {
  id: string;
  task_id: string;
  user_id: string;
  provider_id: string | null;
  channel: "provider_inbox" | "assisted";
  provider_name: string;
  status: BookingStatus;
  expires_at: string;
  scheduled_for: string | null;
  proposed_for: string | null;
}

async function load(bookingId: string): Promise<BookingRow | null> {
  const { data } = await systemWriter()
    .from("bookings")
    .select("id, task_id, user_id, provider_id, channel, provider_name, status, expires_at, scheduled_for, proposed_for")
    .eq("id", bookingId)
    .maybeSingle();
  return (data as BookingRow | null) ?? null;
}

async function activePlanId(taskId: string): Promise<string | null> {
  const { data } = await systemWriter().from("task_plans").select("id").eq("task_id", taskId).eq("status", "active").maybeSingle();
  return data?.id ?? null;
}

async function say(b: BookingRow, content: string, kind: string) {
  await systemWriter()
    .from("task_messages")
    .insert({ task_id: b.task_id, user_id: b.user_id, role: "system", content, metadata: { kind, booking_id: b.id } });
}

async function event(b: BookingRow, type: string, actor: TaskActor, data: Record<string, unknown> = {}) {
  await systemWriter()
    .from("task_events")
    .insert({ task_id: b.task_id, user_id: b.user_id, type, actor, data: { booking_id: b.id, ...data } });
}

/** Tell the customer (link to their task). */
async function toCustomer(b: BookingRow, kind: string, title: string, body: string) {
  await notify([{ userId: b.user_id, kind, title, body, link: `/app/tasks/${b.task_id}`, taskId: b.task_id }]);
}
/** Tell whoever acts for the provider (owner in the app, or the SwaDe team). Never the customer's identity. */
async function toProvider(b: BookingRow, kind: string, title: string, body: string) {
  await notifyProviderSide(b.provider_id, b.channel, { kind, title: b.channel === "assisted" ? `${b.provider_name}: ${title}` : title, body });
}

const actorOf = (s: ProviderSide): TaskActor => (s.kind === "provider" ? "provider" : "operator");
const byWhom = (s: ProviderSide) => (s.kind === "staff" ? " (recorded by the SwaDe team)" : "");

/** Compare-and-set update. Returns false when the booking moved on in the meantime or the DB refused it. */
type BookingPatch = Database["public"]["Tables"]["bookings"]["Update"];
async function setStatus(b: BookingRow, from: BookingStatus, patch: BookingPatch): Promise<boolean> {
  const { data, error } = await systemWriter().from("bookings").update(patch).eq("id", b.id).eq("status", from).select("id");
  if (error) console.error("[bookings] update refused", error.code);
  return !error && Boolean(data?.length);
}

/** Record a high-risk approval the customer gives with an explicit, confirmed click (cancel / accept a new time). */
async function recordInstantApproval(b: BookingRow, action: "cancel_booking" | "modify_booking", summary: string): Promise<string | null> {
  const admin = systemWriter();
  const { data, error } = await admin
    .from("task_approvals")
    .insert({
      task_id: b.task_id,
      user_id: b.user_id,
      action,
      risk: "high",
      summary,
      details: { booking_id: b.id },
      expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    })
    .select("id")
    .single();
  if (error || !data) return null;
  const { error: apErr } = await admin.from("task_approvals").update({ status: "approved" }).eq("id", data.id).eq("status", "pending");
  return apErr ? null : data.id;
}
async function consume(approvalId: string) {
  await systemWriter().from("task_approvals").update({ status: "consumed" }).eq("id", approvalId).eq("status", "approved");
}

/** The booking ended without the work (declined / cancelled): back to the options, booking steps reopened. */
async function backToOptions(b: BookingRow, from: "WAITING_FOR_PROVIDER" | "CONFIRMED", actor: TaskActor, type: string) {
  await transitionTask({ taskId: b.task_id, userId: b.user_id, from, to: "OPTIONS_READY", actor, type, data: { booking_id: b.id } });
  const planId = await activePlanId(b.task_id);
  if (planId) await reopenBookingSteps(b.user_id, planId);
}

// ------------------------------------------------------------ provider side

export async function confirmBooking(bookingId: string, side: ProviderSide, input: { scheduledFor: string; note: string | null }): Promise<LifecycleResult> {
  const b = await load(bookingId);
  if (!b) return fail("Booking not found.");
  if (b.status !== "requested") return fail("This booking request was already answered or cancelled.");
  if (isRequestExpired({ status: b.status, expiresAt: b.expires_at })) return fail("This booking request has expired.");
  const ok = await setStatus(b, "requested", {
    status: "confirmed",
    scheduled_for: input.scheduledFor,
    provider_note: input.note,
    ...(side.kind === "staff" ? { sent_by: side.userId, contact_note: side.note } : {}),
  });
  if (!ok) return fail("This booking couldn't be confirmed. It may have expired or been cancelled.");
  await transitionTask({ taskId: b.task_id, userId: b.user_id, from: "WAITING_FOR_PROVIDER", to: "CONFIRMED", actor: actorOf(side), type: "booking_confirmed", data: { booking_id: b.id } });
  // The job is taken: other providers still asked for a quote are told it's closed.
  const admin = systemWriter();
  const planId = await activePlanId(b.task_id);
  if (planId) {
    await admin.from("task_steps").update({ status: "in_progress" }).eq("plan_id", planId).eq("user_id", b.user_id).eq("kind", "track").eq("status", "pending");
  }
  await admin.from("quote_requests").update({ status: "cancelled" }).eq("task_id", b.task_id).in("status", ["queued", "sent"]);
  await event(b, "booking_confirmed", actorOf(side));
  await say(
    b,
    `${b.provider_name} confirmed the booking for ${formatIst(input.scheduledFor)}${byWhom(side)}.${input.note ? ` Their note: "${input.note}".` : ""} Your name, phone number and address are now shared with them. You pay ${b.provider_name} directly after the work; SwaDe doesn't take payment.`,
    "booking_confirmed",
  );
  await toCustomer(b, "booking_confirmed", `${b.provider_name} confirmed your booking`, `Visit: ${formatIst(input.scheduledFor)}. You pay them directly.`);
  return { ok: true };
}

export async function declineBooking(bookingId: string, side: ProviderSide, reason: string | null): Promise<LifecycleResult> {
  const b = await load(bookingId);
  if (!b) return fail("Booking not found.");
  if (b.status !== "requested") return fail("This booking request was already answered or cancelled.");
  const ok = await setStatus(b, "requested", {
    status: "declined",
    decline_reason: reason,
    ...(side.kind === "staff" ? { sent_by: side.userId, contact_note: side.note } : {}),
  });
  if (!ok) return fail("This booking couldn't be declined. It may have expired or been cancelled.");
  await event(b, "booking_declined", actorOf(side));
  await backToOptions(b, "WAITING_FOR_PROVIDER", actorOf(side), "booking_declined");
  await say(b, `${b.provider_name} can't take the booking${byWhom(side)}${reason ? `: "${reason}"` : "."} Nothing is booked and your contact details weren't shared. You can choose another quote.`, "booking_declined");
  await toCustomer(b, "booking_declined", `${b.provider_name} can't take the booking`, "Nothing is booked. You can choose another quote.");
  return { ok: true };
}

export async function startBooking(bookingId: string, side: ProviderSide): Promise<LifecycleResult> {
  const b = await load(bookingId);
  if (!b) return fail("Booking not found.");
  if (b.status !== "confirmed") return fail("Only a confirmed booking can be started.");
  if (!(await setStatus(b, "confirmed", { status: "in_progress" }))) return fail("Couldn't record the start.");
  await transitionTask({ taskId: b.task_id, userId: b.user_id, from: "CONFIRMED", to: "IN_PROGRESS", actor: actorOf(side), type: "booking_started", data: { booking_id: b.id } });
  await say(b, `${b.provider_name} started the work${byWhom(side)}.`, "booking_started");
  await toCustomer(b, "booking_started", `${b.provider_name} started the work`, "Confirm in SwaDe once it's done.");
  return { ok: true };
}

/** The provider says the job is done (optionally with the final price). The customer still confirms. */
export async function markBookingDone(bookingId: string, side: ProviderSide, finalAmountMinor: number | null): Promise<LifecycleResult> {
  const b = await load(bookingId);
  if (!b) return fail("Booking not found.");
  if (b.status !== "confirmed" && b.status !== "in_progress") return fail("Only an active booking can be marked done.");
  const { data, error } = await systemWriter()
    .from("bookings")
    .update({ provider_done_at: new Date().toISOString(), final_amount_minor: finalAmountMinor })
    .eq("id", b.id)
    .in("status", ["confirmed", "in_progress"])
    .is("provider_done_at", null)
    .select("id");
  if (error || !data?.length) return fail("This job was already marked done.");
  await event(b, "booking_marked_done", actorOf(side), { final_amount_minor: finalAmountMinor });
  await say(
    b,
    `${b.provider_name} says the work is done${byWhom(side)}${finalAmountMinor !== null ? `, final price ${formatInr(finalAmountMinor)} (as stated by the provider)` : ""}. Please confirm once you've checked it.`,
    "booking_marked_done",
  );
  await toCustomer(b, "booking_marked_done", `${b.provider_name} says the work is done`, "Please check it and confirm in SwaDe.");
  return { ok: true };
}

export async function proposeNewTime(bookingId: string, side: ProviderSide, input: { proposedFor: string; note: string | null }): Promise<LifecycleResult> {
  const b = await load(bookingId);
  if (!b) return fail("Booking not found.");
  if (b.status !== "confirmed") return fail("A new time can be proposed for a confirmed booking only.");
  const { data, error } = await systemWriter()
    .from("bookings")
    .update({ proposed_for: input.proposedFor, proposed_note: input.note })
    .eq("id", b.id)
    .eq("status", "confirmed")
    .select("id");
  if (error || !data?.length) return fail("Couldn't propose a new time.");
  await event(b, "booking_time_proposed", actorOf(side));
  await say(
    b,
    `${b.provider_name} asks to move the visit to ${formatIst(input.proposedFor)}${byWhom(side)}${input.note ? `: "${input.note}"` : ""}. Accept the new time or keep ${b.scheduled_for ? formatIst(b.scheduled_for) : "the original time"}.`,
    "booking_time_proposed",
  );
  await toCustomer(b, "booking_time_proposed", `${b.provider_name} asks for a new time`, `Proposed: ${formatIst(input.proposedFor)}. Accept it or keep the original.`);
  return { ok: true };
}

export async function providerCancelBooking(bookingId: string, side: ProviderSide, reason: string | null): Promise<LifecycleResult> {
  const b = await load(bookingId);
  if (!b) return fail("Booking not found.");
  if (b.status !== "confirmed") return fail("Only a confirmed booking can be cancelled here.");
  if (!(await setStatus(b, "confirmed", { status: "cancelled", cancelled_by: "provider", cancel_reason: reason }))) return fail("Couldn't cancel the booking.");
  await event(b, "booking_cancelled", actorOf(side), { by: "provider" });
  await backToOptions(b, "CONFIRMED", actorOf(side), "booking_cancelled");
  await say(b, `${b.provider_name} cancelled the booking${byWhom(side)}${reason ? `: "${reason}"` : "."} You can choose another quote.`, "booking_cancelled");
  await toCustomer(b, "booking_cancelled", `${b.provider_name} cancelled the booking`, "You can choose another quote.");
  return { ok: true };
}

// ------------------------------------------------------------ customer side
// Callers must have confirmed with the customer's RLS client that the booking is theirs.

export async function customerCancelBooking(userId: string, bookingId: string, reason: string | null): Promise<LifecycleResult> {
  const b = await load(bookingId);
  if (!b || b.user_id !== userId) return fail("Booking not found.");
  if (b.status !== "requested" && b.status !== "confirmed") {
    return fail(b.status === "in_progress" ? "The work has already started. Talk to the provider, or contact SwaDe." : "This booking can't be cancelled.");
  }
  const approvalId = await recordInstantApproval(b, "cancel_booking", `Cancel the booking with ${b.provider_name}. Free of charge; ${b.provider_name} will be told.`);
  if (!approvalId) return fail("Couldn't record your confirmation. Please try again.");
  const from = b.status;
  if (!(await setStatus(b, from, { status: "cancelled", cancelled_by: "customer", cancel_reason: reason }))) return fail("This booking changed in the meantime. Refresh the page.");
  await consume(approvalId);
  await event(b, "booking_cancelled", "user", { by: "customer", approval_id: approvalId });
  await backToOptions(b, from === "requested" ? "WAITING_FOR_PROVIDER" : "CONFIRMED", "user", "booking_cancelled");
  await say(b, `You cancelled the booking with ${b.provider_name}. No charge. ${from === "confirmed" ? "They've been told." : "They hadn't confirmed yet."} You can choose another quote.`, "booking_cancelled");
  await toProvider(b, "booking_cancelled", "The customer cancelled the booking", from === "confirmed" ? "The visit is off. No charge applies." : "The request was withdrawn before you confirmed.");
  return { ok: true };
}

export async function respondToProposal(userId: string, bookingId: string, accept: boolean): Promise<LifecycleResult> {
  const b = await load(bookingId);
  if (!b || b.user_id !== userId) return fail("Booking not found.");
  if (b.status !== "confirmed" || !b.proposed_for) return fail("There's no new time to answer.");
  const proposed = b.proposed_for;
  if (accept) {
    if (new Date(proposed) <= new Date()) return fail("That proposed time has already passed.");
    const approvalId = await recordInstantApproval(b, "modify_booking", `Move the visit with ${b.provider_name} to ${formatIst(proposed)}.`);
    if (!approvalId) return fail("Couldn't record your confirmation. Please try again.");
    const { data, error } = await systemWriter()
      .from("bookings")
      .update({ scheduled_for: proposed, proposed_for: null, proposed_note: null })
      .eq("id", b.id)
      .eq("status", "confirmed")
      .eq("proposed_for", proposed)
      .select("id");
    if (error || !data?.length) return fail("This booking changed in the meantime. Refresh the page.");
    await consume(approvalId);
    await event(b, "booking_rescheduled", "user", { approval_id: approvalId });
    await say(b, `You accepted the new time: ${formatIst(proposed)}. ${b.provider_name} has been told.`, "booking_rescheduled");
    await toProvider(b, "booking_rescheduled", "The customer accepted your new time", `Visit: ${formatIst(proposed)}.`);
  } else {
    const { data } = await systemWriter()
      .from("bookings")
      .update({ proposed_for: null, proposed_note: null })
      .eq("id", b.id)
      .eq("status", "confirmed")
      .eq("proposed_for", proposed)
      .select("id");
    if (!data?.length) return fail("This booking changed in the meantime. Refresh the page.");
    await event(b, "booking_reschedule_declined", "user");
    await say(b, `You kept the original time${b.scheduled_for ? ` (${formatIst(b.scheduled_for)})` : ""}. ${b.provider_name} has been told.`, "booking_reschedule_declined");
    await toProvider(b, "booking_reschedule_declined", "The customer kept the original time", b.scheduled_for ? `Visit: ${formatIst(b.scheduled_for)}.` : "The original time stands.");
  }
  return { ok: true };
}

/** The customer confirms the work was done: the booking and the task complete. */
export async function confirmCompletion(userId: string, bookingId: string): Promise<LifecycleResult> {
  const b = await load(bookingId);
  if (!b || b.user_id !== userId) return fail("Booking not found.");
  if (b.status !== "confirmed" && b.status !== "in_progress") return fail("Only an active booking can be completed.");
  const from = b.status;
  if (!(await setStatus(b, from, { status: "completed" }))) return fail("This booking changed in the meantime. Refresh the page.");
  const path = from === "confirmed" ? (["IN_PROGRESS", "COMPLETED"] as const) : (["COMPLETED"] as const);
  const reached = await transitionPath({
    taskId: b.task_id,
    userId,
    from: from === "confirmed" ? "CONFIRMED" : "IN_PROGRESS",
    path: [...path],
    actor: "user",
    type: "booking_completed",
    data: { booking_id: b.id },
    context: { userConfirmedCompletion: true },
  });
  if (reached !== "COMPLETED") console.error("[bookings] task didn't reach COMPLETED", reached);
  const planId = await activePlanId(b.task_id);
  if (planId) {
    await systemWriter()
      .from("task_steps")
      .update({ status: "done", result: { booking_id: b.id } })
      .eq("plan_id", planId)
      .eq("user_id", userId)
      .in("kind", ["track", "confirm_completion"])
      .in("status", ["pending", "in_progress"]);
  }
  await say(b, `You confirmed the work with ${b.provider_name} is done. This task is complete. Thank you for using SwaDe.`, "booking_completed");
  await toProvider(b, "booking_completed", "The customer confirmed the job is done", "Thank you. The booking is complete.");
  return { ok: true };
}
