import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { BOOKING_COLUMNS, type BookingRow } from "@/server/tasks/queries";

/**
 * Bookings addressed to the signed-in provider's businesses, read with their
 * own session (RLS provider policy + column grants: no customer id). The
 * customer's contact details come only from booking_contact(), which returns
 * them only while the booking is confirmed or in progress.
 */
export interface ProviderBooking {
  booking: BookingRow;
  brief: string | null;
  contact: { name: string | null; phone: string | null; address: string | null } | null;
}

export async function loadProviderBookings(providerIds: string[]): Promise<ProviderBooking[]> {
  if (providerIds.length === 0) return [];
  const supabase = await createSupabaseServerClient();
  const { data: bookings, error } = await supabase
    .from("bookings")
    .select(BOOKING_COLUMNS)
    .in("provider_id", providerIds)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error || !bookings?.length) return []; // PGRST205 before the bookings migration: none
  const rows = bookings as BookingRow[];
  const { data: quotes } = await supabase.from("quotations").select("id, request_id").in("id", rows.map((b) => b.quotation_id));
  const requestIds = (quotes ?? []).map((q) => q.request_id);
  const { data: requests } = requestIds.length
    ? await supabase.from("quote_requests").select("id, brief").in("id", requestIds)
    : { data: [] as { id: string; brief: string }[] };
  const briefByRequest = new Map((requests ?? []).map((r) => [r.id, r.brief]));
  const requestByQuote = new Map((quotes ?? []).map((q) => [q.id, q.request_id]));
  return Promise.all(
    rows.map(async (b) => {
      let contact: ProviderBooking["contact"] = null;
      if (b.status === "confirmed" || b.status === "in_progress") {
        const { data } = await supabase.rpc("booking_contact", { p_booking: b.id });
        const c = Array.isArray(data) ? data[0] : null;
        if (c) contact = { name: c.contact_name, phone: c.contact_phone, address: c.service_address };
      }
      const req = requestByQuote.get(b.quotation_id);
      return { booking: b, brief: req ? (briefByRequest.get(req) ?? null) : null, contact };
    }),
  );
}
