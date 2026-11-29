import "server-only";
import { cache } from "react";
import { parseRequestFields, type RequestField } from "@/domain/catalog/request-fields";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { systemWriter } from "@/server/system/admin-client";

/**
 * Service catalog (database is the source of truth). Reads use the user's RLS
 * client (catalog is readable by signed-in users). Admin changes use the
 * system writer after requireStaff() with role admin.
 */

export interface CatalogCategory {
  id: string;
  label: string;
  description: string | null;
  active: boolean;
  fields: RequestField[];
  subcategories: { id: string; slug: string; label: string; active: boolean }[];
}

/**
 * The catalog is the same for every signed-in user (RLS: readable by all
 * authenticated users) and changes rarely, so it's cached per server process
 * for a short time. Admin changes below clear it at once; other instances
 * pick changes up within CATALOG_TTL_MS.
 */
const CATALOG_TTL_MS = 60_000;
let categoriesCache: { at: number; data: CatalogCategory[] } | null = null;
let areasCache: { at: number; data: AreaRow[] } | null = null;

export function invalidateCatalog() {
  categoriesCache = null;
  areasCache = null;
}

async function allCategories(): Promise<CatalogCategory[]> {
  if (categoriesCache && Date.now() - categoriesCache.at < CATALOG_TTL_MS) return categoriesCache.data;
  const supabase = await createSupabaseServerClient();
  const [{ data: cats, error }, { data: subs }] = await Promise.all([
    supabase.from("service_categories").select("id, label, description, active, sort, request_fields").order("sort"),
    supabase.from("service_subcategories").select("id, category_id, slug, label, active, sort").order("sort"),
  ]);
  if (error) {
    // PGRST205: catalog not migrated yet.
    if (error.code !== "PGRST205") console.error("[catalog] list failed", error.code);
    return [];
  }
  if (!cats || cats.length === 0) return []; // never cache an empty read (e.g. a session without access)
  const data = cats.map((c) => ({
    id: c.id,
    label: c.label,
    description: c.description,
    active: c.active,
    fields: parseRequestFields(c.request_fields),
    subcategories: (subs ?? [])
      .filter((sub) => sub.category_id === c.id)
      .map((sub) => ({ id: sub.id, slug: sub.slug, label: sub.label, active: sub.active })),
  }));
  categoriesCache = { at: Date.now(), data };
  return data;
}

export const listCategories = cache(async (opts: { activeOnly?: boolean } = {}): Promise<CatalogCategory[]> => {
  const all = await allCategories();
  if (!opts.activeOnly) return all;
  return all.filter((c) => c.active).map((c) => ({ ...c, subcategories: c.subcategories.filter((sub) => sub.active) }));
});

export async function getCategory(id: string | null): Promise<CatalogCategory | null> {
  if (!id) return null;
  return (await listCategories()).find((c) => c.id === id) ?? null;
}

type AreaRow = { id: string; slug: string; locality: string; city: string; state: string; center_lat: number | null; center_lng: number | null; radius_km: number | null; active: boolean };

export const listAreas = cache(async (): Promise<AreaRow[]> => {
  if (areasCache && Date.now() - areasCache.at < CATALOG_TTL_MS) return areasCache.data;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("service_areas").select("id, slug, locality, city, state, center_lat, center_lng, radius_km, active").order("city").order("locality");
  if (error || !data || data.length === 0) return [];
  areasCache = { at: Date.now(), data: data as AreaRow[] };
  return areasCache.data;
});

// ------------------------------------------------------------ admin changes

export type CatalogResult = { ok: true } | { ok: false; message: string };

function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export async function addArea(input: {
  locality: string;
  city: string;
  state: string;
  /** Optional approximate center (e.g. read off a map); both or neither. */
  center?: { lat: number; lng: number } | null;
  radiusKm?: number;
  centerSource?: string;
}): Promise<CatalogResult> {
  const locality = input.locality.trim().replace(/\s+/g, " ");
  const city = input.city.trim().replace(/\s+/g, " ");
  const state = input.state.trim().replace(/\s+/g, " ");
  if (locality.length < 2 || city.length < 2 || state.length < 2 || locality.length > 80 || city.length > 80 || state.length > 80) {
    return { ok: false, message: "Enter a locality, city and state (2–80 characters each)." };
  }
  const slug = slugify(`${city}-${locality}`);
  if (slug.length < 2) return { ok: false, message: "Use letters or numbers in the names." };
  const c = input.center;
  if (c && !(Number.isFinite(c.lat) && Number.isFinite(c.lng) && Math.abs(c.lat) <= 90 && Math.abs(c.lng) <= 180)) {
    return { ok: false, message: "The center isn't a valid location." };
  }
  const radius = input.radiusKm ?? 2;
  if (!(radius >= 0.5 && radius <= 25)) return { ok: false, message: "Radius must be 0.5–25 km." };
  const { error } = await systemWriter()
    .from("service_areas")
    .insert({
      slug,
      locality,
      city,
      state,
      center_lat: c ? Math.round(c.lat * 1e5) / 1e5 : null,
      center_lng: c ? Math.round(c.lng * 1e5) / 1e5 : null,
      radius_km: radius,
      center_source: c ? (input.centerSource?.trim().slice(0, 200) || "Approximate: set by SwaDe staff") : null,
    });
  if (error) return { ok: false, message: error.code === "23505" ? "That area already exists." : "Couldn't add the area." };
  invalidateCatalog();
  return { ok: true };
}

export async function setCategoryActive(id: string, active: boolean): Promise<CatalogResult> {
  const { data, error } = await systemWriter().from("service_categories").update({ active }).eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, message: "Couldn't update the category." };
  invalidateCatalog();
  return { ok: true };
}

export async function addSubcategory(categoryId: string, label: string): Promise<CatalogResult> {
  const clean = label.trim().replace(/\s+/g, " ");
  if (clean.length < 2 || clean.length > 80) return { ok: false, message: "Enter a name of 2–80 characters." };
  const slug = slugify(clean);
  if (slug.length < 2) return { ok: false, message: "Use letters or numbers in the name." };
  const { error } = await systemWriter().from("service_subcategories").insert({ category_id: categoryId, slug, label: clean });
  if (error) return { ok: false, message: error.code === "23505" ? "That subcategory already exists." : "Couldn't add the subcategory." };
  invalidateCatalog();
  return { ok: true };
}
