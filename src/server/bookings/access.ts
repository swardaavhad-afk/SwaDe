import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { myProviderIds } from "@/server/quotes/inbox";

/**
 * Ownership checks with the user's own session (RLS), before any system write.
 * A user can be both a customer and a provider, so each check is explicit.
 */

/** The booking belongs to a task the signed-in customer owns. */
export async function customerOwnsBooking(bookingId: string): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { data: b } = await supabase.from("bookings").select("id, task_id").eq("id", bookingId).maybeSingle();
  if (!b) return false;
  const { data: t } = await supabase.from("tasks").select("id").eq("id", b.task_id).maybeSingle(); // tasks RLS: owner only
  return Boolean(t);
}

/** The booking is addressed to a business the signed-in user owns. */
export async function providerOwnsBooking(bookingId: string): Promise<boolean> {
  const ids = await myProviderIds();
  if (ids.length === 0) return false;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("bookings").select("id").eq("id", bookingId).in("provider_id", ids).maybeSingle();
  return Boolean(data);
}
