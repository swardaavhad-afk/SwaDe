import "server-only";
import { systemWriter } from "@/server/system/admin-client";

/**
 * SwaDe team dispatch queue (assisted channel). Staff contact providers who
 * don't use the SwaDe app, record that they did, and record the reply.
 * Callers must have passed requireStaff(). Staff see the brief and the
 * provider's contact details, not the customer's identity.
 */

export interface DispatchItem {
  id: string;
  providerId: string | null;
  providerName: string;
  providerPhone: string | null;
  providerContact: string | null;
  brief: string;
  channel: "provider_inbox" | "assisted";
  status: "queued" | "sent" | "quoted" | "declined" | "cancelled";
  sentAt: string | null;
  contactNote: string | null;
  expiresAt: string;
  createdAt: string;
}

export async function dispatchQueue(): Promise<DispatchItem[]> {
  const admin = systemWriter();
  const { data } = await admin
    .from("quote_requests")
    .select("id, provider_id, provider_name, brief, channel, status, sent_at, contact_note, expires_at, created_at")
    .in("status", ["queued", "sent"])
    .gt("expires_at", new Date().toISOString())
    .order("created_at")
    .limit(200);
  const rows = data ?? [];
  const ids = [...new Set(rows.map((r) => r.provider_id).filter((v): v is string => Boolean(v)))];
  const { data: providers } = ids.length
    ? await admin.from("providers").select("id, phone, contact_name").in("id", ids)
    : { data: [] as { id: string; phone: string; contact_name: string | null }[] };
  const byId = new Map((providers ?? []).map((p) => [p.id, p]));
  return rows.map((r) => ({
    id: r.id,
    providerId: r.provider_id,
    providerName: r.provider_name,
    providerPhone: r.provider_id ? (byId.get(r.provider_id)?.phone ?? null) : null,
    providerContact: r.provider_id ? (byId.get(r.provider_id)?.contact_name ?? null) : null,
    brief: r.brief,
    channel: r.channel,
    status: r.status,
    sentAt: r.sent_at,
    contactNote: r.contact_note,
    expiresAt: r.expires_at,
    createdAt: r.created_at,
  }));
}

export async function markContacted(
  staffId: string,
  requestId: string,
  note: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const admin = systemWriter();
  const { data, error } = await admin
    .from("quote_requests")
    .update({ status: "sent", sent_by: staffId, contact_note: note })
    .eq("id", requestId)
    .eq("status", "queued")
    .gt("expires_at", new Date().toISOString())
    .select("id, task_id, user_id, provider_name");
  if (error || !data?.length) return { ok: false, message: "This request isn't waiting to be contacted any more." };
  const r = data[0];
  await admin
    .from("task_events")
    .insert({ task_id: r.task_id, user_id: r.user_id, type: "quote_request_contacted", actor: "operator", data: { request_id: r.id } });
  return { ok: true };
}
