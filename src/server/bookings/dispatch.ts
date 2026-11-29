import "server-only";
import { BOOKING_TTL_HOURS, priceLine, type BookingScope } from "@/domain/bookings/bookings";
import type { PriceType } from "@/domain/quotes/quotes";
import { notifyProviderSide } from "@/server/notifications/notify";
import { systemWriter } from "@/server/system/admin-client";
import { transitionPath } from "@/server/tasks/transitions";

/**
 * Persist an approved booking request (called by the execution engine after
 * the user's approval was checked). Provider with a SwaDe account → their
 * inbox; otherwise → the SwaDe team queue (assisted). The database refuses a
 * booking that doesn't match the approval (quote, amount, contact details) or
 * the quote, and allows only one active booking per task.
 */

export function bookingScopeFrom(details: unknown): BookingScope | null {
  const d = details && typeof details === "object" && !Array.isArray(details) ? (details as Record<string, unknown>) : null;
  if (!d || typeof d.quotation_id !== "string") return null;
  const provider = d.provider as Record<string, unknown> | undefined;
  const price = d.price as Record<string, unknown> | undefined;
  const share = d.share as Record<string, unknown> | undefined;
  if (!provider || typeof provider.id !== "string" || typeof provider.name !== "string") return null;
  if (!price || typeof price.type !== "string") return null;
  if (!share || typeof share.name !== "string" || typeof share.phone !== "string" || typeof share.address !== "string") return null;
  return {
    quotation_id: d.quotation_id,
    provider: { id: provider.id, name: provider.name },
    price: {
      type: price.type as PriceType,
      amount_minor: typeof price.amount_minor === "number" ? price.amount_minor : null,
      visit_charge_minor: typeof price.visit_charge_minor === "number" ? price.visit_charge_minor : null,
    },
    scope: typeof d.scope === "string" ? d.scope : "",
    preferred_time: typeof d.preferred_time === "string" ? d.preferred_time : null,
    payment: "direct_to_provider",
    share: { name: share.name, phone: share.phone, address: share.address },
    share_when: "after_provider_confirms",
  };
}

export async function dispatchBooking(params: {
  userId: string;
  taskId: string;
  approvalId: string;
  details: unknown;
}): Promise<{ bookingId: string; channel: "provider_inbox" | "assisted"; providerName: string }> {
  const scope = bookingScopeFrom(params.details);
  if (!scope) throw new Error("approval has no booking scope");
  const admin = systemWriter();
  const { data: provider } = await admin.from("providers").select("id, owner_user_id, listing_status").eq("id", scope.provider.id).maybeSingle();
  if (!provider || provider.listing_status !== "listed") throw new Error("provider no longer listed");
  const channel = provider.owner_user_id ? ("provider_inbox" as const) : ("assisted" as const);
  const { data, error } = await admin
    .from("bookings")
    .insert({
      task_id: params.taskId,
      user_id: params.userId,
      quotation_id: scope.quotation_id,
      provider_id: scope.provider.id,
      approval_id: params.approvalId,
      provider_name: scope.provider.name,
      channel,
      price_type: scope.price.type,
      approved_amount_minor: scope.price.amount_minor,
      visit_charge_minor: scope.price.visit_charge_minor,
      preferred_time: scope.preferred_time,
      contact_name: scope.share.name,
      contact_phone: scope.share.phone,
      service_address: scope.share.address,
      expires_at: new Date(Date.now() + BOOKING_TTL_HOURS * 3600_000).toISOString(),
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`booking insert failed: ${error?.code ?? "no row"}`);
  await notifyProviderSide(scope.provider.id, channel, {
    kind: "booking_request",
    title: channel === "provider_inbox" ? "New booking request" : `Call ${scope.provider.name} to confirm a booking`,
    body:
      channel === "provider_inbox"
        ? `A customer chose your quote. Confirm a visit time or decline within ${BOOKING_TTL_HOURS} hours.`
        : `${scope.provider.name} doesn't use the SwaDe app. Confirm a visit time with them and record it.`,
  });
  return { bookingId: data.id, channel, providerName: scope.provider.name };
}

/** After the book step is done: move the task on and tell the user plainly. */
export async function afterBookingDispatch(params: {
  userId: string;
  taskId: string;
  planId: string;
  result: { bookingId: string; channel: "provider_inbox" | "assisted"; providerName: string };
  scope: BookingScope;
}) {
  const admin = systemWriter();
  const { userId, taskId, result, scope } = params;
  // The track step starts only once the provider confirms (lifecycle.confirmBooking).
  await transitionPath({
    taskId,
    userId,
    from: "APPROVED",
    path: ["EXECUTING", "WAITING_FOR_PROVIDER"],
    actor: "system",
    type: "booking_requested",
    data: { booking_id: result.bookingId, channel: result.channel },
  });
  const how =
    result.channel === "provider_inbox"
      ? `Sent to ${result.providerName} in their SwaDe inbox.`
      : `A SwaDe team member will call ${result.providerName} to confirm.`;
  await admin.from("task_messages").insert({
    task_id: taskId,
    user_id: userId,
    role: "system",
    content: `Booking request: ${priceLine({ priceType: scope.price.type, amountMinor: scope.price.amount_minor, visitChargeMinor: scope.price.visit_charge_minor })}. ${how} They have ${BOOKING_TTL_HOURS} hours to confirm a visit time. Nothing is booked until they confirm, and your contact details aren't shared before then.`,
    metadata: { kind: "booking_requested", booking_id: result.bookingId },
  });
}
