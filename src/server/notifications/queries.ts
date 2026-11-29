import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** The signed-in user's notifications, read with their own session (RLS: recipient only). */

export interface NotificationRow {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  task_id: string | null;
  read_at: string | null;
  created_at: string;
}

export async function unreadCount(): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count, error } = await supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
  return error ? 0 : (count ?? 0); // before the migration: none
}

export async function listMine(limit = 50): Promise<NotificationRow[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("notifications")
    .select("id, kind, title, body, link, task_id, read_at, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  return error ? [] : ((data ?? []) as NotificationRow[]);
}
