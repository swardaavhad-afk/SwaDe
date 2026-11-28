import "server-only";
import { bookingSummary, isRequestExpired, type BookingScope, type ChooseQuoteInput } from "@/domain/bookings/bookings";
import type { Json } from "@/lib/supabase/database.types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requestApproval } from "@/server/approvals/service";
import { systemWriter } from "@/server/system/admin-client";
import { transitionTask } from "@/server/tasks/transitions";

/**
 * The customer chooses a quote. SwaDe asks for a high-risk approval whose
 * immutable scope says exactly what happens: which provider, the price they
 * quoted, that payment goes to the provider directly, and which contact
 * details will be shared once (and only once) the provider confirms.
 */

export type ChooseResult = { ok: true } | { ok: false; message: string };

/** Booking steps of a plan, reopened so the customer can choose again (after a decline, expiry or cancellation). */
export async function reopenBookingSteps(userId: string, planId: string) {
  const admin = systemWriter();
  await admin
    .from("task_steps")
    .update({ status: "pending", result: null })
    .eq("plan_id", planId)
    .eq("user_id", userId)
    .or("kind.eq.book,kind.eq.track,kind.eq.confirm_completion,and(kind.eq.approve,action_kind.eq.confirm_paid_booking)");
}

/**
 * Close booking requests the provider didn't answer in time (computed expiry,
 * persisted lazily) so a new choice is possible. Returns true if one was closed.
 */
export async function closeExpiredRequest(userId: string, taskId: string): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { data: active } = await supabase.from("bookings").select("id, status, expires_at").eq("task_id", taskId).eq("status", "requested");
  const expired = (active ?? []).filter((b) => isRequestExpired({ status: b.status, expiresAt: b.expires_at }));
  if (expired.length === 0) return false;
  const admin = systemWriter();
  for (const b of expired) {
    await admin
      .from("bookings")
      .update({ status: "cancelled", cancelled_by: "system", cancel_reason: "No reply in time" })
      .eq("id", b.id)
      .eq("status", "requested");
    await admin.from("task_events").insert({ task_id: taskId, user_id: userId, type: "booking_expired", actor: "system", data: { booking_id: b.id } });
  }
  const { data: plan } = await supabase.from("task_plans").select("id").eq("task_id", taskId).eq("status", "active").maybeSingle();
  if (plan) await reopenBookingSteps(userId, plan.id);
  return true;
}

export async function requestBookingApproval(userId: string, taskId: string, input: ChooseQuoteInput): Promise<ChooseResult> {
  const supabase = await createSupabaseServerClient(); // ownership via RLS
  const { data: task } = await supabase.from("tasks").select("id, state").eq("id", taskId).maybeSingle();
  if (!task) return { ok: false, message: "We couldn't find that task." };

  // An unanswered booking request that expired frees the task for a new choice.
  const hadExpired = task.state === "WAITING_FOR_PROVIDER" ? await closeExpiredRequest(userId, taskId) : false;
  const { data: activeBooking } = await supabase
    .from("bookings")
    .select("id")
    .eq("task_id", taskId)
    .in("status", ["requested", "confirmed", "in_progress"])
    .maybeSingle();
  if (activeBooking) return { ok: false, message: "This task already has a booking in progress." };
  if (task.state !== "OPTIONS_READY" && task.state !== "WAITING_FOR_PROVIDER") {
    return { ok: false, message: "You can choose a quote once quotes have come in." };
  }

  const { data: quote } = await supabase
    .from("quotations")
    .select("id, task_id, provider_id, provider_name, price_type, amount_minor, visit_charge_minor, scope, valid_until")
    .eq("id", input.quotationId)
    .eq("task_id", taskId)
    .maybeSingle();
  if (!quote || !quote.provider_id) return { ok: false, message: "Choose one of the quotes for this task." };
  const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
  if (quote.valid_until && quote.valid_until < today) return { ok: false, message: "This quote has expired. Choose another one." };

  const { data: plan } = await supabase.from("task_plans").select("id").eq("task_id", taskId).eq("status", "active").maybeSingle();
  if (!plan) return { ok: false, message: "This task has no plan." };
  const { data: steps } = await supabase.from("task_steps").select("id, kind, status, action_kind, availability").eq("plan_id", plan.id);
  const gate = steps?.find((s) => s.kind === "approve" && s.action_kind === "confirm_paid_booking" && s.status === "pending");
  const book = steps?.find((s) => s.kind === "book");
  if (!gate || !book || book.availability !== "available" || book.status !== "pending") {
    return { ok: false, message: "This plan can't book a provider yet." };
  }

  const { data: profile } = await supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle();
  const name = (profile?.full_name ?? "").trim() || "SwaDe customer";

  // Quotes still arriving (another round): look at the options first.
  if (task.state === "WAITING_FOR_PROVIDER") {
    const moved = await transitionTask({
      taskId,
      userId,
      from: "WAITING_FOR_PROVIDER",
      to: "OPTIONS_READY",
      actor: "user",
      type: hadExpired ? "booking_request_closed" : "options_reviewed",
    });
    if (!moved) return { ok: false, message: "This task changed in the meantime. Refresh the page." };
  }

  const scope: BookingScope = {
    quotation_id: quote.id,
    provider: { id: quote.provider_id, name: quote.provider_name },
    price: {
      type: quote.price_type,
      amount_minor: quote.amount_minor === null ? null : Number(quote.amount_minor),
      visit_charge_minor: quote.visit_charge_minor === null ? null : Number(quote.visit_charge_minor),
    },
    scope: quote.scope,
    preferred_time: input.preferredTime,
    payment: "direct_to_provider",
    share: { name, phone: input.phone, address: input.address },
    share_when: "after_provider_confirms",
  };
  const r = await requestApproval({
    userId,
    taskId,
    stepId: gate.id,
    summary: bookingSummary(scope),
    amountMinor: scope.price.amount_minor,
    details: scope as unknown as Json,
  });
  return r.ok ? { ok: true } : { ok: false, message: r.message };
}
