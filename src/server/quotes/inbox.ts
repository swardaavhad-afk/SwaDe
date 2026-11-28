import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * The provider's inbox: quote requests addressed to businesses the signed-in
 * user owns. Read with the user's own session (RLS: provider policy + column
 * grants, so no customer identity is visible).
 */

export async function myProviderIds(): Promise<string[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("my_provider_ids");
  if (error || !data) return [];
  // setof uuid comes back as an array of strings (or objects on some versions).
  return (data as unknown[]).map((v) => (typeof v === "string" ? v : String((v as Record<string, unknown>).my_provider_ids)));
}

export async function loadInbox() {
  const ids = await myProviderIds();
  if (ids.length === 0) return { providerIds: [], requests: [], quotes: [] };
  const supabase = await createSupabaseServerClient();
  const [{ data: requests }, { data: quotes }] = await Promise.all([
    supabase
      .from("quote_requests")
      .select("id, provider_id, provider_name, brief, channel, status, sent_at, responded_at, decline_reason, expires_at, created_at")
      .in("provider_id", ids)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("quotations")
      .select("id, request_id, price_type, amount_minor, visit_charge_minor, scope, valid_until, created_at")
      .in("provider_id", ids)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  return { providerIds: ids, requests: requests ?? [], quotes: quotes ?? [] };
}

/** True only if this request is addressed to a business the user owns. */
export async function ownsRequest(requestId: string): Promise<boolean> {
  const ids = await myProviderIds();
  if (ids.length === 0) return false;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("quote_requests").select("id, provider_id").eq("id", requestId).in("provider_id", ids).maybeSingle();
  return Boolean(data);
}
