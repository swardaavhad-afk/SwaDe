import "server-only";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { isAccountsAvailable } from "@/lib/integrations";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Data Access Layer: the only place that resolves "who is the current user".
 * With Cache Components, call these from components rendered inside <Suspense>.
 */

export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type Preferences = Database["public"]["Tables"]["user_preferences"]["Row"];

export interface SessionUser {
  id: string;
  email: string | null;
}

/** Verified against the Supabase Auth server (not just the cookie). Deduped per request. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  await connection(); // request-time only
  if (!isAccountsAvailable()) return null;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return { id: data.user.id, email: data.user.email ?? null };
});

export async function requireUser(nextPath = "/app"): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(`/signin?next=${encodeURIComponent(nextPath)}`);
  return user;
}

export const getProfile = cache(async (userId: string): Promise<Profile | null> => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
  return data;
});

export const getPreferences = cache(async (userId: string): Promise<Preferences | null> => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("user_preferences").select("*").eq("user_id", userId).maybeSingle();
  return data;
});

/** Signed-in AND onboarded; otherwise redirects to the right step. */
export async function requireOnboardedUser(nextPath = "/app") {
  const user = await requireUser(nextPath);
  const profile = await getProfile(user.id);
  if (!profile) {
    // Profile row is created by a DB trigger; missing means the migration isn't applied.
    throw new Error("Profile not found. Has the database migration been applied?");
  }
  if (!profile.onboarded_at) redirect("/onboarding");
  return { user, profile };
}

/**
 * SwaDe staff (operators and admins). Roles can only be changed in the
 * database (users have no grant on profiles.role), never from the app.
 * Non-staff get a 404 so staff pages aren't advertised.
 */
export async function requireStaff(nextPath = "/ops") {
  const { user, profile } = await requireOnboardedUser(nextPath);
  if (profile.role !== "operator" && profile.role !== "admin") notFound();
  return { user, profile, role: profile.role as "operator" | "admin" };
}
