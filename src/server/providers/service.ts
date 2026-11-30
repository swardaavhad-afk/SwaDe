import "server-only";
import {
  canChangeListing,
  type ListingStatus,
  type OperatorProviderInput,
  type ProviderInput,
  AVAILABILITY_HOURS,
} from "@/domain/providers/schemas";
import type { Database, Json } from "@/lib/supabase/database.types";
import { systemWriter } from "@/server/system/admin-client";

/**
 * Provider directory management. All writes go through the system writer
 * AFTER the caller's role (staff) or ownership (self-registration) has been
 * checked by the action. Every change is recorded in provider_events.
 *
 * Staff reads use the system writer too: staff need contact details to
 * onboard and review providers. That's privileged staff access, gated by
 * requireStaff(), and it's never used for customer-facing reads (those use
 * RLS, see directory.ts).
 */

export type ProviderRow = Database["public"]["Tables"]["providers"]["Row"];
export type ServiceResult<T = null> = { ok: true; data: T } | { ok: false; message: string; field?: string };

/** Categories must exist and be active; subcategories must be active and belong to a chosen category. */
export async function checkCatalog(
  categories: string[],
  subcategoryIds: string[],
): Promise<{ ok: true } | { ok: false; message: string; field: string }> {
  const admin = systemWriter();
  const { data: cats } = await admin.from("service_categories").select("id").in("id", categories).eq("active", true);
  if ((cats ?? []).length !== categories.length) {
    return {
      ok: false,
      message: "Choose services SwaDe currently lists.",
      field: "categories",
    };
  }
  if (subcategoryIds.length) {
    const { data: subs } = await admin.from("service_subcategories").select("id, category_id").in("id", subcategoryIds).eq("active", true);
    if ((subs ?? []).length !== new Set(subcategoryIds).size || (subs ?? []).some((s) => !categories.includes(s.category_id))) {
      return {
        ok: false,
        message: "Specialities must belong to the services you chose.",
        field: "subcategoryIds",
      };
    }
  }
  return { ok: true };
}

export async function areaIdsFor(slugs: string[]): Promise<string[] | null> {
  if (slugs.length === 0) return [];
  const { data } = await systemWriter().from("service_areas").select("id, slug").in("slug", slugs).eq("active", true);
  if (!data || data.length !== new Set(slugs).size) return null;
  return data.map((a) => a.id);
}

export async function providerEvent(
  providerId: string,
  actorUserId: string | null,
  actorRole: "operator" | "admin" | "provider" | "system",
  type: string,
  data?: Json,
) {
  const { error } = await systemWriter()
    .from("provider_events")
    .insert({
      provider_id: providerId,
      actor_user_id: actorUserId,
      actor_role: actorRole,
      type,
      data: data ?? null,
    });
  if (error) console.error("[providers] event failed", error.code);
}

async function insertProvider(
  input: ProviderInput,
  meta: {
    source: ProviderRow["source"];
    sourceNote: string;
    ownerUserId: string | null;
    createdBy: string;
  },
): Promise<ServiceResult<{ id: string }>> {
  const catalog = await checkCatalog(input.categories, input.subcategoryIds);
  if (!catalog.ok) return catalog;
  const areaIds = await areaIdsFor(input.areaSlugs);
  if (!areaIds)
    return {
      ok: false,
      message: "Choose a service area SwaDe covers.",
      field: "areaSlugs",
    };

  const admin = systemWriter();
  const { data: provider, error } = await admin
    .from("providers")
    .insert({
      business_name: input.businessName,
      description: input.description,
      languages: input.languages,
      years_in_business: input.yearsInBusiness,
      working_hours: input.workingHours,
      base_lat: input.base?.lat ?? null,
      base_lng: input.base?.lng ?? null,
      service_radius_km: input.serviceRadiusKm,
      accepts_scheduling: input.acceptsScheduling,
      contact_name: input.contactName,
      phone: input.phone,
      email: input.email,
      source: meta.source,
      source_note: meta.sourceNote,
      // Consent was explicitly given on the form (checked by the schema).
      consent_at: new Date().toISOString(),
      owner_user_id: meta.ownerUserId,
      created_by: meta.createdBy,
    })
    .select("id")
    .single();
  if (error || !provider) {
    if (error?.code === "23505") {
      return {
        ok: false,
        message: "A provider with this phone number is already registered.",
        field: "phone",
      };
    }
    console.error("[providers] insert failed", error?.code);
    return {
      ok: false,
      message: "Couldn't save the provider. Please try again.",
    };
  }

  const [{ error: svcErr }, { error: areaErr }, { error: subErr }] = await Promise.all([
    admin.from("provider_services").insert(
      input.categories.map((c) => ({
        provider_id: provider.id,
        category_id: c,
        details: input.serviceDetails,
      })),
    ),
    areaIds.length
      ? admin.from("provider_areas").insert(areaIds.map((a) => ({ provider_id: provider.id, area_id: a })))
      : Promise.resolve({ error: null }),
    input.subcategoryIds.length
      ? admin.from("provider_subcategories").insert(
          input.subcategoryIds.map((s) => ({
            provider_id: provider.id,
            subcategory_id: s,
          })),
        )
      : Promise.resolve({ error: null }),
  ]);
  if (svcErr || areaErr || subErr) {
    console.error("[providers] services/areas insert failed", svcErr?.code, areaErr?.code, subErr?.code);
    await admin.from("providers").delete().eq("id", provider.id);
    return {
      ok: false,
      message: "Couldn't save the provider's services. Please try again.",
    };
  }
  return { ok: true, data: { id: provider.id } };
}

/** Staff onboarding: a record obtained directly from the provider (or a partner/permitted source) with consent. */
export async function createProviderByStaff(
  staff: { userId: string; role: "operator" | "admin" },
  input: OperatorProviderInput,
): Promise<ServiceResult<{ id: string }>> {
  const r = await insertProvider(input, {
    source: input.source,
    sourceNote: input.sourceNote,
    ownerUserId: null,
    createdBy: staff.userId,
  });
  if (r.ok)
    await providerEvent(r.data.id, staff.userId, staff.role, "created", {
      source: input.source,
    });
  return r;
}

/** Voluntary self-registration by a signed-in provider. Starts pending review. */
export async function selfRegisterProvider(userId: string, input: ProviderInput): Promise<ServiceResult<{ id: string }>> {
  const { data: existing } = await systemWriter().from("providers").select("id").eq("owner_user_id", userId).maybeSingle();
  if (existing) return { ok: false, message: "You've already registered a business." };
  const r = await insertProvider(input, {
    source: "self_registration",
    sourceNote: "Registered by the provider through the SwaDe website.",
    ownerUserId: userId,
    createdBy: userId,
  });
  if (r.ok) await providerEvent(r.data.id, userId, "provider", "self_registered");
  return r;
}

export async function setListingStatus(
  staff: { userId: string; role: "operator" | "admin" },
  providerId: string,
  to: ListingStatus,
): Promise<ServiceResult> {
  const admin = systemWriter();
  const { data: p } = await admin.from("providers").select("id, listing_status").eq("id", providerId).maybeSingle();
  if (!p) return { ok: false, message: "Provider not found." };
  if (!canChangeListing(p.listing_status, to)) {
    return {
      ok: false,
      message: `A ${p.listing_status} provider can't be moved to ${to}.`,
    };
  }
  const { data: updated, error } = await admin
    .from("providers")
    .update({
      listing_status: to,
      listed_at: to === "listed" ? new Date().toISOString() : null,
    })
    .eq("id", providerId)
    .eq("listing_status", p.listing_status)
    .select("id");
  if (error || !updated?.length)
    return {
      ok: false,
      message: "This provider changed in the meantime. Refresh and try again.",
    };
  await providerEvent(providerId, staff.userId, staff.role, `listing_${to}`, {
    from: p.listing_status,
  });
  return { ok: true, data: null };
}

/**
 * "Available now" is an explicit, short-lived confirmation by the provider:
 * either the provider themselves (signed in) or SwaDe staff who just spoke to
 * them. It expires on its own (max 8 h, enforced by the database).
 */
export async function setAvailability(
  actor: { userId: string; role: "operator" | "admin" | "provider" },
  providerId: string,
  hours: number | null,
): Promise<ServiceResult> {
  if (hours !== null && !AVAILABILITY_HOURS.includes(hours as (typeof AVAILABILITY_HOURS)[number])) {
    return { ok: false, message: "Choose how long they're available." };
  }
  const admin = systemWriter();
  const { data: p } = await admin.from("providers").select("id, listing_status, owner_user_id").eq("id", providerId).maybeSingle();
  if (!p) return { ok: false, message: "Provider not found." };
  if (actor.role === "provider" && p.owner_user_id !== actor.userId) return { ok: false, message: "Provider not found." };
  if (p.listing_status !== "listed")
    return {
      ok: false,
      message: "Only listed providers can show availability.",
    };
  const until = hours === null ? null : new Date(Date.now() + hours * 3600_000).toISOString();
  const { error } = await admin
    .from("providers")
    .update({
      available_until: until,
      availability_confirmed_by: until ? (actor.role === "provider" ? "provider" : "staff") : null,
    })
    .eq("id", providerId);
  if (error) {
    console.error("[providers] availability failed", error.code);
    return { ok: false, message: "Couldn't update availability." };
  }
  await providerEvent(providerId, actor.userId, actor.role, until ? "availability_confirmed" : "availability_cleared", until ? { hours } : null);
  return { ok: true, data: null };
}

// ----------------------------------------------------------------- reads

export interface StaffProviderView extends ProviderRow {
  categories: string[];
  subcategories: string[];
  serviceDetails: string | null;
  areas: { slug: string; locality: string; city: string }[];
  events: Database["public"]["Tables"]["provider_events"]["Row"][];
}

export async function listProvidersForStaff() {
  const { data, error } = await systemWriter()
    .from("providers")
    .select("id, business_name, listing_status, verification_status, source, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(`list providers failed: ${error.code}`);
  return data;
}

export async function getProviderForStaff(id: string): Promise<StaffProviderView | null> {
  const admin = systemWriter();
  const { data: p } = await admin.from("providers").select("*").eq("id", id).maybeSingle();
  if (!p) return null;
  const [{ data: services }, { data: links }, { data: events }, { data: subLinks }] = await Promise.all([
    admin.from("provider_services").select("category_id, details").eq("provider_id", id),
    admin.from("provider_areas").select("area_id").eq("provider_id", id),
    admin.from("provider_events").select("*").eq("provider_id", id).order("created_at"),
    admin.from("provider_subcategories").select("subcategory_id").eq("provider_id", id),
  ]);
  const { data: subs } = (subLinks ?? []).length
    ? await admin
        .from("service_subcategories")
        .select("id, label")
        .in(
          "id",
          (subLinks ?? []).map((l) => l.subcategory_id),
        )
    : { data: [] as { id: string; label: string }[] };
  const { data: areas } = await admin
    .from("service_areas")
    .select("id, slug, locality, city")
    .in(
      "id",
      (links ?? []).map((l) => l.area_id),
    );
  return {
    ...p,
    categories: (services ?? []).map((s) => s.category_id),
    subcategories: (subs ?? []).map((s) => s.label),
    serviceDetails: services?.[0]?.details ?? null,
    areas: (areas ?? []).map((a) => ({
      slug: a.slug,
      locality: a.locality,
      city: a.city,
    })),
    events: events ?? [],
  };
}

/** The signed-in provider's own registration (ownership check by owner_user_id). */
export async function getOwnRegistration(userId: string) {
  const { data } = await systemWriter()
    .from("providers")
    .select("id, business_name, listing_status, verification_status, created_at, available_until, availability_confirmed_by")
    .eq("owner_user_id", userId)
    .maybeSingle();
  return data;
}

export async function activeAreas() {
  const { data } = await systemWriter()
    .from("service_areas")
    .select("slug, locality, city, center_lat, center_lng")
    .eq("active", true)
    .order("city");
  return data ?? [];
}
