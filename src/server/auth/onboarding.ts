import "server-only";
import type { z } from "zod";
import type { onboardingSchema } from "@/domain/auth/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type OnboardingData = z.output<typeof onboardingSchema>;

/**
 * Save the account setup (name, phone, language, city, optional location) for the
 * signed-in user, as that user (RLS). Shared by the website form and the native app.
 * Keeps the original onboarding time when used again from settings.
 */
export async function saveOnboarding(userId: string, d: OnboardingData): Promise<{ ok: true } | { ok: false; message: string }> {
  const supabase = await createSupabaseServerClient();
  const now = new Date().toISOString();
  const { data: existing } = await supabase.from("profiles").select("onboarded_at").eq("id", userId).maybeSingle();

  const { error: profileError } = await supabase
    .from("profiles")
    .update({
      full_name: d.fullName,
      phone: d.phone,
      preferred_language: d.preferredLanguage,
      onboarded_at: existing?.onboarded_at ?? now,
    })
    .eq("id", userId);

  const { error: prefError } = await supabase
    .from("user_preferences")
    .update({
      location_label: d.locationLabel ?? (d.locationConsent ? "Current location (approximate)" : null),
      city: d.city,
      latitude: d.latitude,
      longitude: d.longitude,
      location_consented_at: d.locationConsent ? now : null,
    })
    .eq("user_id", userId);

  if (profileError || prefError) {
    console.error("onboarding save failed", { profileError: profileError?.code, prefError: prefError?.code });
    return { ok: false, message: "We couldn't save your details. Please try again." };
  }
  return { ok: true };
}
