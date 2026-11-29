import "server-only";
import { canResumeListing, needsReview, profileDiff, PROFILE_FIELD_LABELS, reviewOutstanding, type ProfileSnapshot, type ProviderProfileInput } from "@/domain/providers/portal";

/** Profile saves per provider per day (abuse and notification-spam protection). */
export const MAX_PROFILE_UPDATES_PER_DAY = 20;
import { isIssueOpen } from "@/domain/issues/issues";
import { isActive as isBookingActive } from "@/domain/bookings/bookings";
import { isOpen as isRequestOpen } from "@/domain/quotes/quotes";
import type { Json } from "@/lib/supabase/database.types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { notify, staffIds } from "@/server/notifications/notify";
import { systemWriter } from "@/server/system/admin-client";
import { areaIdsFor, checkCatalog, providerEvent } from "./service";

/**
 * Provider portal (Phase 11): a provider manages their own listing. Every
 * function first finds the business owned by the signed-in user (owner_user_id)
 * and acts only on it; writes go through the system writer and are recorded
 * in provider_events (the team sees them in the provider's history).
 */

export type PortalResult = { ok: true; message?: string } | { ok: false; message: string; field?: string };
const fail = (message: string, field?: string): PortalResult => ({ ok: false, message, field });

async function ownProvider(userId: string) {
  const { data } = await systemWriter()
    .from("providers")
    .select(
      "id, business_name, phone, contact_name, email, description, languages, years_in_business, working_hours, base_lat, base_lng, service_radius_km, accepts_scheduling, listing_status, verification_status, available_until, availability_confirmed_by, created_at",
    )
    .eq("owner_user_id", userId)
    .maybeSingle();
  return data;
}

async function snapshot(providerId: string, p: NonNullable<Awaited<ReturnType<typeof ownProvider>>>): Promise<ProfileSnapshot & { areaSlugs: string[] }> {
  const admin = systemWriter();
  const [{ data: services }, { data: subs }, { data: links }] = await Promise.all([
    admin.from("provider_services").select("category_id, details").eq("provider_id", providerId),
    admin.from("provider_subcategories").select("subcategory_id").eq("provider_id", providerId),
    admin.from("provider_areas").select("area_id").eq("provider_id", providerId),
  ]);
  const areaIds = (links ?? []).map((l) => l.area_id);
  const { data: areaRows } = areaIds.length ? await admin.from("service_areas").select("id, slug").in("id", areaIds) : { data: [] as { id: string; slug: string }[] };
  const areaSlugs = (areaRows ?? []).map((a) => a.slug);
  return {
    contact_name: p.contact_name,
    email: p.email,
    description: p.description,
    service_details: services?.[0]?.details ?? null,
    languages: p.languages ?? [],
    years_in_business: p.years_in_business,
    working_hours: p.working_hours,
    base_location: p.base_lat !== null && p.base_lng !== null ? { lat: Number(p.base_lat), lng: Number(p.base_lng) } : null,
    service_radius_km: p.service_radius_km === null ? null : Number(p.service_radius_km),
    accepts_scheduling: p.accepts_scheduling,
    categories: (services ?? []).map((s) => s.category_id),
    subcategories: (subs ?? []).map((s) => s.subcategory_id),
    areas: (links ?? []).map((l) => l.area_id),
    areaSlugs,
  };
}

/** The signed-in provider's profile (or null if they don't have a business on SwaDe). */
export async function loadOwnProfile(userId: string) {
  const p = await ownProvider(userId);
  if (!p) return null;
  const s = await snapshot(p.id, p);
  const { data: events } = await systemWriter()
    .from("provider_events")
    .select("type, actor_role, created_at, data")
    .eq("provider_id", p.id)
    .order("created_at", { ascending: false })
    .limit(30);
  return { provider: p, profile: s, events: events ?? [], canResume: canResumeListing(p.listing_status, events ?? []) };
}

export async function updateOwnProfile(userId: string, input: ProviderProfileInput): Promise<PortalResult> {
  const p = await ownProvider(userId);
  if (!p) return fail("This account doesn't have a business on SwaDe.");
  if (p.listing_status === "rejected") return fail("This registration wasn't accepted. Contact SwaDe.");
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { data: recent } = await systemWriter()
    .from("provider_events")
    .select("type, created_at")
    .eq("provider_id", p.id)
    .in("type", ["profile_updated", "profile_review_needed", "profile_reviewed"])
    .order("created_at", { ascending: false })
    .limit(200);
  if ((recent ?? []).filter((e) => e.type === "profile_updated" && e.created_at >= since).length >= MAX_PROFILE_UPDATES_PER_DAY) {
    return fail("You've updated your profile many times today. Please try again tomorrow, or contact SwaDe.");
  }
  const reviewAlreadyOpen = reviewOutstanding(recent ?? []);
  const catalog = await checkCatalog(input.categories, input.subcategoryIds);
  if (!catalog.ok) return fail(catalog.message, catalog.field);
  const areaIds = await areaIdsFor(input.areaSlugs);
  if (!areaIds) return fail("Choose a service area SwaDe covers.", "areaSlugs");

  const before = await snapshot(p.id, p);
  const after: ProfileSnapshot = {
    contact_name: input.contactName,
    email: input.email,
    description: input.description,
    service_details: input.serviceDetails,
    languages: input.languages,
    years_in_business: input.yearsInBusiness,
    working_hours: input.workingHours,
    base_location: input.base,
    service_radius_km: input.serviceRadiusKm,
    accepts_scheduling: input.acceptsScheduling,
    categories: input.categories,
    subcategories: input.subcategoryIds,
    areas: areaIds,
  };
  const diff = profileDiff(before, after);
  if (diff.fields.length === 0) return { ok: true, message: "Nothing changed." };

  const admin = systemWriter();
  const { error } = await admin
    .from("providers")
    .update({
      contact_name: input.contactName,
      email: input.email,
      description: input.description,
      languages: input.languages,
      years_in_business: input.yearsInBusiness,
      working_hours: input.workingHours,
      base_lat: input.base?.lat ?? null,
      base_lng: input.base?.lng ?? null,
      service_radius_km: input.serviceRadiusKm,
      accepts_scheduling: input.acceptsScheduling,
    })
    .eq("id", p.id)
    .eq("owner_user_id", userId);
  if (error) {
    console.error("[portal] profile update failed", error.code);
    return fail("Couldn't save your profile. Please try again.");
  }

  // Services, specialities and areas: add what's new, remove what's gone, update charges.
  const removedSubs = before.subcategories.filter((s) => !after.subcategories.includes(s));
  const addedSubs = after.subcategories.filter((s) => !before.subcategories.includes(s));
  const results = await Promise.all([
    diff.addedCategories.length
      ? admin.from("provider_services").insert(diff.addedCategories.map((c) => ({ provider_id: p.id, category_id: c, details: input.serviceDetails })))
      : Promise.resolve({ error: null }),
    diff.removedCategories.length ? admin.from("provider_services").delete().eq("provider_id", p.id).in("category_id", diff.removedCategories) : Promise.resolve({ error: null }),
    diff.addedAreas.length ? admin.from("provider_areas").insert(diff.addedAreas.map((a) => ({ provider_id: p.id, area_id: a }))) : Promise.resolve({ error: null }),
    diff.removedAreas.length ? admin.from("provider_areas").delete().eq("provider_id", p.id).in("area_id", diff.removedAreas) : Promise.resolve({ error: null }),
    addedSubs.length ? admin.from("provider_subcategories").insert(addedSubs.map((s) => ({ provider_id: p.id, subcategory_id: s }))) : Promise.resolve({ error: null }),
    removedSubs.length ? admin.from("provider_subcategories").delete().eq("provider_id", p.id).in("subcategory_id", removedSubs) : Promise.resolve({ error: null }),
  ]);
  const failed = results.find((r) => r.error);
  if (failed?.error) console.error("[portal] services/areas update failed", failed.error.code);
  if (diff.fields.includes("service_details")) {
    await admin.from("provider_services").update({ details: input.serviceDetails }).eq("provider_id", p.id);
  }

  const review = needsReview(p.listing_status, diff);
  await providerEvent(p.id, userId, "provider", "profile_updated", {
    fields: diff.fields.map((f) => PROFILE_FIELD_LABELS[f]),
    added_categories: diff.addedCategories,
    removed_categories: diff.removedCategories,
    added_areas: diff.addedAreas.length,
    removed_areas: diff.removedAreas.length,
  } as Json);
  if (review) {
    await providerEvent(p.id, userId, "provider", "profile_review_needed", { added_categories: diff.addedCategories, added_areas: diff.addedAreas.length } as Json);
  }
  // Notify the team only when a review newly opens (repeated edits don't spam them).
  if (review && !reviewAlreadyOpen) {
    const staff = await staffIds();
    await notify(
      staff.map((s) => ({
        userId: s,
        kind: "provider_review",
        title: `${p.business_name} added ${diff.addedCategories.length ? "services" : "areas"}: please review`,
        body: diff.addedCategories.length ? `New services: ${diff.addedCategories.join(", ")}.` : "New service areas.",
        link: `/ops/providers/${p.id}`,
      })),
    );
  }
  if (failed?.error) return fail("Your details were saved, but some services or areas couldn't be updated. Please try again.");
  return {
    ok: true,
    message: review ? "Saved. The SwaDe team will review the new services or areas; your listing stays live." : "Saved.",
  };
}

/** The provider takes their listing out of searches (open requests and bookings stay theirs to answer). */
export async function pauseOwnListing(userId: string): Promise<PortalResult> {
  const p = await ownProvider(userId);
  if (!p) return fail("This account doesn't have a business on SwaDe.");
  if (p.listing_status !== "listed") return fail("Only a listed business can be paused.");
  const { data, error } = await systemWriter()
    .from("providers")
    .update({ listing_status: "unlisted", listed_at: null, available_until: null, availability_confirmed_by: null })
    .eq("id", p.id)
    .eq("listing_status", "listed")
    .select("id");
  if (error || !data?.length) return fail("Your listing changed in the meantime. Refresh the page.");
  await providerEvent(p.id, userId, "provider", "listing_paused_by_provider", { from: "listed" });
  return { ok: true, message: "Paused. You won't appear in new searches until you resume." };
}

/** Resume a pause the provider made themselves (not a SwaDe team decision). */
export async function resumeOwnListing(userId: string): Promise<PortalResult> {
  const p = await ownProvider(userId);
  if (!p) return fail("This account doesn't have a business on SwaDe.");
  const { data: events } = await systemWriter().from("provider_events").select("type, actor_role, created_at").eq("provider_id", p.id);
  if (!canResumeListing(p.listing_status, events ?? [])) {
    return fail(p.listing_status === "unlisted" ? "Your listing was changed by the SwaDe team. Contact SwaDe to resume." : "Your listing isn't paused.");
  }
  const { data, error } = await systemWriter()
    .from("providers")
    .update({ listing_status: "listed", listed_at: new Date().toISOString() })
    .eq("id", p.id)
    .eq("listing_status", "unlisted")
    .select("id");
  if (error || !data?.length) return fail("Your listing changed in the meantime. Refresh the page.");
  await providerEvent(p.id, userId, "provider", "listing_resumed_by_provider", { from: "unlisted" });
  return { ok: true, message: "Resumed. You can appear in searches again." };
}

/** Real counts for the provider's dashboard (their own session: RLS provider policies). */
export async function providerDashboard(providerId: string) {
  const supabase = await createSupabaseServerClient();
  const [{ data: requests }, { data: bookings }, { data: issues }] = await Promise.all([
    supabase.from("quote_requests").select("status, expires_at").eq("provider_id", providerId).in("status", ["sent", "queued"]),
    supabase.from("bookings").select("status, expires_at, scheduled_for").eq("provider_id", providerId).in("status", ["requested", "confirmed", "in_progress"]),
    supabase.from("issues").select("status").eq("provider_id", providerId),
  ]);
  const now = new Date();
  const upcoming = (bookings ?? [])
    .filter((b) => (b.status === "confirmed" || b.status === "in_progress") && b.scheduled_for)
    .map((b) => b.scheduled_for as string)
    .sort();
  return {
    quoteRequestsToAnswer: (requests ?? []).filter((r) => isRequestOpen({ status: r.status, expiresAt: r.expires_at }, now)).length,
    bookingRequestsToAnswer: (bookings ?? []).filter((b) => b.status === "requested" && isBookingActive({ status: b.status, expiresAt: b.expires_at }, now)).length,
    activeJobs: (bookings ?? []).filter((b) => b.status === "confirmed" || b.status === "in_progress").length,
    nextVisit: upcoming[0] ?? null,
    openIssues: (issues ?? []).filter((i) => isIssueOpen(i.status)).length,
  };
}
