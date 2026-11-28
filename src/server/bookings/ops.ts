import "server-only";
import { isRequestExpired } from "@/domain/bookings/bookings";
import { systemWriter } from "@/server/system/admin-client";
import { BOOKING_COLUMNS, type BookingRow } from "@/server/tasks/queries";

/**
 * SwaDe team queue for bookings with providers who don't use the app
 * (assisted). Callers must have passed requireStaff(). Staff see the provider's
 * phone (to call them) and, once the booking is confirmed, the customer's
 * contact details so they can pass them on to the provider, and nothing more.
 */
export interface StaffBooking {
  booking: BookingRow;
  brief: string | null;
  providerPhone: string | null;
  contact: { name: string | null; phone: string | null; address: string | null } | null;
}

export async function staffBookingQueue(): Promise<StaffBooking[]> {
  const admin = systemWriter();
  const { data, error } = await admin
    .from("bookings")
    .select(`${BOOKING_COLUMNS}, contact_name, contact_phone, service_address`)
    .eq("channel", "assisted")
    .in("status", ["requested", "confirmed", "in_progress"])
    .order("created_at")
    .limit(100);
  if (error || !data) return []; // PGRST205 before the bookings migration
  const rows = data.filter((b) => !isRequestExpired({ status: b.status, expiresAt: b.expires_at }));
  if (rows.length === 0) return [];
  const providerIds = [...new Set(rows.map((b) => b.provider_id).filter((v): v is string => Boolean(v)))];
  const [{ data: providers }, { data: quotes }] = await Promise.all([
    providerIds.length ? admin.from("providers").select("id, phone").in("id", providerIds) : Promise.resolve({ data: [] as { id: string; phone: string }[] }),
    admin.from("quotations").select("id, request_id").in("id", rows.map((b) => b.quotation_id)),
  ]);
  const requestIds = (quotes ?? []).map((q) => q.request_id);
  const { data: requests } = requestIds.length
    ? await admin.from("quote_requests").select("id, brief").in("id", requestIds)
    : { data: [] as { id: string; brief: string }[] };
  const phoneBy = new Map((providers ?? []).map((p) => [p.id, p.phone]));
  const requestByQuote = new Map((quotes ?? []).map((q) => [q.id, q.request_id]));
  const briefBy = new Map((requests ?? []).map((r) => [r.id, r.brief]));
  return rows.map((b) => {
    const { contact_name, contact_phone, service_address, ...booking } = b;
    const active = b.status === "confirmed" || b.status === "in_progress";
    const req = requestByQuote.get(b.quotation_id);
    return {
      booking: booking as BookingRow,
      brief: req ? (briefBy.get(req) ?? null) : null,
      providerPhone: b.provider_id ? (phoneBy.get(b.provider_id) ?? null) : null,
      contact: active ? { name: contact_name, phone: contact_phone, address: service_address } : null,
    };
  });
}
