import "server-only";
import type { AreaRef, DirectoryEntry } from "@/domain/providers/matching";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Customer-side directory read. Uses the user's RLS client, so the database
 * guarantees only LISTED providers and only non-contact columns come back
 * (no phone, email, consent or source notes). Category-independent: works for
 * any category in the catalog.
 */
export async function loadDirectory(categoryId: string | null): Promise<{ entries: DirectoryEntry[]; areas: AreaRef[] }> {
  const supabase = await createSupabaseServerClient();
  const { data: areaRows, error: areaErr } = await supabase.from("service_areas").select("id, slug, locality, city");
  // PGRST205: directory not migrated yet → behave as an empty directory.
  if (areaErr) {
    if (areaErr.code !== "PGRST205") console.error("[directory] areas failed", areaErr.code);
    return { entries: [], areas: [] };
  }
  const areaById = new Map((areaRows ?? []).map((a) => [a.id, { slug: a.slug, locality: a.locality, city: a.city }]));
  const areas = [...areaById.values()];
  if (!categoryId) return { entries: [], areas };

  const { data: services } = await supabase.from("provider_services").select("provider_id, details").eq("category_id", categoryId);
  const ids = (services ?? []).map((s) => s.provider_id);
  if (ids.length === 0) return { entries: [], areas };

  const [{ data: providers }, { data: links }, { data: subLinks }, { data: subs }] = await Promise.all([
    supabase
      .from("providers")
      .select("id, business_name, description, languages, years_in_business, working_hours, source, verification_status, listed_at")
      .in("id", ids)
      .eq("listing_status", "listed"),
    supabase.from("provider_areas").select("provider_id, area_id").in("provider_id", ids),
    supabase.from("provider_subcategories").select("provider_id, subcategory_id").in("provider_id", ids),
    supabase.from("service_subcategories").select("id, label").eq("category_id", categoryId),
  ]);

  const details = new Map((services ?? []).map((s) => [s.provider_id, s.details]));
  const subLabel = new Map((subs ?? []).map((s) => [s.id, s.label]));
  const entries: DirectoryEntry[] = (providers ?? []).map((p) => ({
    id: p.id,
    businessName: p.business_name,
    description: p.description,
    source: p.source,
    verificationStatus: p.verification_status,
    listedAt: p.listed_at,
    serviceDetails: details.get(p.id) ?? null,
    languages: p.languages,
    yearsInBusiness: p.years_in_business,
    workingHours: p.working_hours,
    // Only subcategories of THIS category.
    subcategories: (subLinks ?? [])
      .filter((l) => l.provider_id === p.id && subLabel.has(l.subcategory_id))
      .map((l) => subLabel.get(l.subcategory_id)!),
    areas: (links ?? [])
      .filter((l) => l.provider_id === p.id)
      .map((l) => areaById.get(l.area_id))
      .filter((a): a is AreaRef => Boolean(a)),
  }));
  return { entries, areas };
}
