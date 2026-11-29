import "server-only";
import { formatInr, PRICE_TYPE_LABELS, validUntilFrom, type QuoteInput } from "@/domain/quotes/quotes";
import { notify } from "@/server/notifications/notify";
import { systemWriter } from "@/server/system/admin-client";
import { transitionTask } from "@/server/tasks/transitions";

/**
 * Record a provider's answer to a quote request: a quote or a decline.
 * Callers must have authorised the actor first (the provider owns the request,
 * or a staff member recorded it from the provider). The database re-checks:
 * the request must be open and not expired, and quotes are immutable.
 */

export type RespondResult = { ok: true } | { ok: false; message: string };

type Actor = { kind: "provider"; userId: string } | { kind: "staff"; userId: string; sourceNote: string };

export async function recordResponse(
  requestId: string,
  actor: Actor,
  answer: { kind: "quote"; quote: QuoteInput } | { kind: "decline"; reason: string | null },
): Promise<RespondResult> {
  const admin = systemWriter();
  const { data: r } = await admin
    .from("quote_requests")
    .select("id, task_id, user_id, provider_id, provider_name, status, expires_at")
    .eq("id", requestId)
    .maybeSingle();
  if (!r) return { ok: false, message: "Request not found." };
  if (new Date(r.expires_at) <= new Date())
    return { ok: false, message: "This request has expired. The customer was told there was no response." };
  if (r.status === "queued" && actor.kind === "staff") {
    // Staff reached the provider and got the answer in the same call.
    const { error } = await admin
      .from("quote_requests")
      .update({ status: "sent", sent_by: actor.userId })
      .eq("id", r.id)
      .eq("status", "queued");
    if (error) return { ok: false, message: "Couldn't update the request." };
  } else if (r.status !== "sent") {
    return { ok: false, message: r.status === "cancelled" ? "The customer cancelled this request." : "This request was already answered." };
  }

  const actorRole = actor.kind === "provider" ? ("provider" as const) : ("operator" as const);
  let message: string;
  if (answer.kind === "quote") {
    const q = answer.quote;
    const { error } = await admin.from("quotations").insert({
      request_id: r.id,
      task_id: r.task_id,
      user_id: r.user_id,
      provider_id: r.provider_id,
      provider_name: r.provider_name,
      price_type: q.priceType,
      amount_minor: q.amount,
      visit_charge_minor: q.visitCharge,
      scope: q.scope,
      materials: q.materials,
      timing: q.timing,
      exclusions: q.exclusions,
      warranty: q.warranty,
      valid_until: validUntilFrom(q.validDays),
      notes: q.notes,
      source: actor.kind,
      recorded_by: actor.userId,
      source_note: actor.kind === "staff" ? actor.sourceNote : null,
    });
    if (error) {
      console.error("[quotes] insert failed", error.code);
      return { ok: false, message: error.code === "23505" ? "This request was already answered." : "Couldn't save the quote." };
    }
    const { error: stErr } = await admin.from("quote_requests").update({ status: "quoted" }).eq("id", r.id).eq("status", "sent");
    if (stErr) console.error("[quotes] request status failed", stErr.code);
    const price = q.amount !== null ? formatInr(q.amount) : "price after inspection";
    message = `${r.provider_name} sent a quote: ${price} (${PRICE_TYPE_LABELS[q.priceType].toLowerCase()})${
      actor.kind === "staff" ? ", recorded by the SwaDe team" : ""
    }. Compare it in your plan. Nothing is booked.`;
  } else {
    const { error } = await admin
      .from("quote_requests")
      .update({ status: "declined", decline_reason: answer.reason })
      .eq("id", r.id)
      .eq("status", "sent");
    if (error) return { ok: false, message: "Couldn't record the decline." };
    message = `${r.provider_name} can't take this on${answer.reason ? `: "${answer.reason}"` : "."}`;
  }

  await admin.from("task_events").insert({
    task_id: r.task_id,
    user_id: r.user_id,
    type: answer.kind === "quote" ? "quote_received" : "quote_declined",
    actor: actorRole,
    data: { request_id: r.id },
  });
  await admin.from("task_messages").insert({
    task_id: r.task_id,
    user_id: r.user_id,
    role: "system",
    content: message,
    metadata: { kind: answer.kind === "quote" ? "quote_received" : "quote_declined" },
  });
  await notify([
    {
      userId: r.user_id,
      kind: answer.kind === "quote" ? "quote_received" : "quote_declined",
      title: answer.kind === "quote" ? `New quote from ${r.provider_name}` : `${r.provider_name} declined your request`,
      body: message,
      link: `/app/tasks/${r.task_id}`,
      taskId: r.task_id,
    },
  ]);

  // First quote: the customer has options to look at. Not while a booking request
  // is pending: then the task is waiting for that provider's confirmation.
  const { data: task } = await admin.from("tasks").select("state").eq("id", r.task_id).single();
  const { count: activeBookings } = await admin
    .from("bookings")
    .select("id", { count: "exact", head: true })
    .eq("task_id", r.task_id)
    .in("status", ["requested", "confirmed", "in_progress"]);
  if (answer.kind === "quote" && task?.state === "WAITING_FOR_PROVIDER" && (activeBookings ?? 0) === 0) {
    await transitionTask({
      taskId: r.task_id,
      userId: r.user_id,
      from: "WAITING_FOR_PROVIDER",
      to: "OPTIONS_READY",
      actor: "system",
      type: "quotes_ready",
    });
  }
  // Every request answered (or cancelled): collecting is finished.
  const { count } = await admin
    .from("quote_requests")
    .select("id", { count: "exact", head: true })
    .eq("task_id", r.task_id)
    .in("status", ["queued", "sent"]);
  if ((count ?? 0) === 0) {
    const { count: quotes } = await admin.from("quotations").select("id", { count: "exact", head: true }).eq("task_id", r.task_id);
    await admin
      .from("task_steps")
      .update({ status: "done", result: { quotes: quotes ?? 0 } })
      .eq("task_id", r.task_id)
      .eq("kind", "collect_quotes")
      .eq("status", "in_progress");
  }
  return { ok: true };
}
