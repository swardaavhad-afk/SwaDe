"use server";

import { redirect } from "next/navigation";
import {
  fieldErrors,
  magicLinkSchema,
  onboardingSchema,
  safeNextPath,
  signInSchema,
  signUpSchema,
} from "@/domain/auth/schemas";
import { publicEnv } from "@/lib/env";
import { isAccountsAvailable } from "@/lib/integrations";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getProfile, requireUser } from "./dal";

export type AuthFormState =
  | { status: "idle" }
  | { status: "error"; message?: string; fields?: Record<string, string>; values?: Record<string, string> }
  | { status: "check_email"; email: string };

const GENERIC_ERROR = "Something went wrong on our side. Please try again in a moment.";

function siteUrl(): string {
  // Use configured site URL, never the request Host header (host-header injection).
  return publicEnv.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
}

function callbackUrl(next: string): string {
  return `${siteUrl()}/auth/callback?next=${encodeURIComponent(next)}`;
}

function str(formData: FormData, key: string): string | undefined {
  const v = formData.get(key);
  return typeof v === "string" ? v : undefined;
}

function guard(): AuthFormState | null {
  return isAccountsAvailable() ? null : { status: "error", message: "Accounts aren't available yet." };
}

export async function signUpAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const blocked = guard();
  if (blocked) return blocked;
  const raw = { fullName: str(formData, "fullName"), email: str(formData, "email"), password: str(formData, "password") };
  const parsed = signUpSchema.safeParse(raw);
  if (!parsed.success) {
    return { status: "error", fields: fieldErrors(parsed.error), values: { fullName: raw.fullName ?? "", email: raw.email ?? "" } };
  }
  const next = safeNextPath(str(formData, "next"), "/app");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: callbackUrl(`/onboarding?next=${encodeURIComponent(next)}`),
      data: { full_name: parsed.data.fullName },
    },
  });
  if (error) {
    const message =
      error.code === "weak_password"
        ? "Choose a stronger password."
        : error.code === "over_email_send_rate_limit" || error.status === 429
          ? "Too many attempts. Please wait a few minutes and try again."
          : error.code === "email_address_invalid"
            ? "We can't send email to that address. Please use another."
            : GENERIC_ERROR;
    return { status: "error", message, values: { fullName: parsed.data.fullName, email: parsed.data.email } };
  }
  // Email confirmation disabled in the project → we already have a session.
  if (data.session) redirect(`/onboarding?next=${encodeURIComponent(next)}`);
  // Supabase returns success for existing addresses too (prevents account enumeration).
  return { status: "check_email", email: parsed.data.email };
}

export async function signInAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const blocked = guard();
  if (blocked) return blocked;
  const raw = { email: str(formData, "email"), password: str(formData, "password") };
  const parsed = signInSchema.safeParse(raw);
  if (!parsed.success) return { status: "error", fields: fieldErrors(parsed.error), values: { email: raw.email ?? "" } };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    const message =
      error.code === "email_not_confirmed"
        ? "Please confirm your email first. Check your inbox for the link."
        : error.status === 429
          ? "Too many attempts. Please wait a few minutes and try again."
          : error.code === "invalid_credentials"
            ? "That email and password don't match."
            : GENERIC_ERROR;
    return { status: "error", message, values: { email: parsed.data.email } };
  }
  redirect(safeNextPath(str(formData, "next"), "/app"));
}

export async function magicLinkAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const blocked = guard();
  if (blocked) return blocked;
  const raw = { email: str(formData, "email") };
  const parsed = magicLinkSchema.safeParse(raw);
  if (!parsed.success) return { status: "error", fields: fieldErrors(parsed.error), values: { email: raw.email ?? "" } };

  const next = safeNextPath(str(formData, "next"), "/app");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    options: { emailRedirectTo: callbackUrl(next), shouldCreateUser: true },
  });
  if (error) {
    const message = error.status === 429 ? "Too many attempts. Please wait a few minutes and try again." : GENERIC_ERROR;
    return { status: "error", message, values: { email: parsed.data.email } };
  }
  return { status: "check_email", email: parsed.data.email };
}

export async function signOutAction(): Promise<void> {
  if (isAccountsAvailable()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  redirect("/");
}

export async function saveOnboardingAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const user = await requireUser("/onboarding");
  const raw = Object.fromEntries(
    ["fullName", "phone", "preferredLanguage", "locationLabel", "city", "latitude", "longitude", "locationConsent"]
      .map((k) => [k, str(formData, k)])
      .filter(([, v]) => v !== undefined && v !== ""),
  );
  const parsed = onboardingSchema.safeParse(raw);
  const values = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, String(v)]));
  if (!parsed.success) return { status: "error", fields: fieldErrors(parsed.error), values };

  const d = parsed.data;
  const supabase = await createSupabaseServerClient();
  const now = new Date().toISOString();
  const existing = await getProfile(user.id);

  const { error: profileError } = await supabase
    .from("profiles")
    .update({
      full_name: d.fullName,
      phone: d.phone,
      preferred_language: d.preferredLanguage,
      // Keep the original onboarding time when this form is used from settings.
      onboarded_at: existing?.onboarded_at ?? now,
    })
    .eq("id", user.id);

  const { error: prefError } = await supabase
    .from("user_preferences")
    .update({
      location_label: d.locationLabel ?? (d.locationConsent ? "Current location (approximate)" : null),
      city: d.city,
      latitude: d.latitude,
      longitude: d.longitude,
      location_consented_at: d.locationConsent ? now : null,
    })
    .eq("user_id", user.id);

  if (profileError || prefError) {
    console.error("onboarding save failed", { profileError: profileError?.code, prefError: prefError?.code });
    return { status: "error", message: "We couldn't save your details. Please try again.", values };
  }
  redirect(safeNextPath(str(formData, "next"), "/app"));
}
