"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireOnboardedUser } from "@/server/auth/dal";

const uuid = z.uuid();
/** Only in-app paths (the database enforces the same shape). */
const safePath = (p: string | null | undefined) => (p && /^\/[A-Za-z0-9/_?=&.-]*$/.test(p) && !p.startsWith("//") ? p : "/app/notifications");

/** Open a notification: mark it read (RLS: own rows, read_at only), then go to its link. */
export async function openNotificationAction(fd: FormData): Promise<void> {
  await requireOnboardedUser("/app/notifications");
  const id = fd.get("id");
  if (typeof id !== "string" || !uuid.safeParse(id).success) redirect("/app/notifications");
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("notifications").select("link, read_at").eq("id", id).maybeSingle();
  if (data && !data.read_at) await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id).is("read_at", null);
  revalidatePath("/app", "layout");
  redirect(safePath(data?.link));
}

/** Mark every unread notification read. */
export async function markAllReadAction(): Promise<void> {
  await requireOnboardedUser("/app/notifications");
  const supabase = await createSupabaseServerClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  revalidatePath("/app", "layout");
}
