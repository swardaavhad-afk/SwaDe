import "server-only";
import { systemWriter } from "@/server/system/admin-client";

/**
 * In-app notifications (Phase 13 lite). Server-written, one row per recipient.
 * Best effort: a failed notification is logged and never breaks the action
 * that caused it (the task thread remains the record of truth).
 *
 * Provider- and staff-facing text must never contain the customer's identity
 * or contact details; callers pass only job-level facts.
 */

export interface NotificationInput {
  userId: string;
  kind: string;
  title: string;
  body?: string | null;
  /** In-app path, e.g. /app/tasks/<id> or /providers/inbox. */
  link?: string | null;
  taskId?: string | null;
}

const clip = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1)}…`);

export async function notify(entries: NotificationInput[]): Promise<void> {
  const rows = entries
    .filter((e) => e.userId)
    .map((e) => ({
      user_id: e.userId,
      kind: clip(e.kind, 40),
      title: clip(e.title, 140),
      body: e.body ? clip(e.body, 400) : null,
      link: e.link ?? null,
      task_id: e.taskId ?? null,
    }));
  if (rows.length === 0) return;
  const { error } = await systemWriter().from("notifications").insert(rows);
  // PGRST205: table not migrated yet. Anything else: log, don't fail the caller.
  if (error && error.code !== "PGRST205") console.error("[notifications] insert failed", error.code);
}

/** The SwaDe account that owns a provider business (null if they don't use the app). System decision. */
export async function providerOwner(providerId: string | null): Promise<string | null> {
  if (!providerId) return null;
  const { data } = await systemWriter().from("providers").select("owner_user_id").eq("id", providerId).maybeSingle();
  return data?.owner_user_id ?? null;
}

/** SwaDe team members who handle assisted work (operators and admins). Capped. */
export async function staffIds(): Promise<string[]> {
  const { data } = await systemWriter().from("profiles").select("id").in("role", ["operator", "admin"]).limit(50);
  return (data ?? []).map((r) => r.id);
}

/** Notify the people who act for a provider: the owner in the app, or the SwaDe team for assisted providers. */
export async function notifyProviderSide(
  providerId: string | null,
  channel: "provider_inbox" | "assisted",
  n: Omit<NotificationInput, "userId" | "link">,
  links: { provider?: string; staff?: string } = {},
): Promise<void> {
  if (channel === "provider_inbox") {
    const owner = await providerOwner(providerId);
    if (owner) await notify([{ ...n, userId: owner, link: links.provider ?? "/providers/inbox", taskId: null }]);
    return;
  }
  const staff = await staffIds();
  await notify(staff.map((userId) => ({ ...n, userId, link: links.staff ?? "/ops/dispatch", taskId: null })));
}
