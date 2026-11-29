"use server";

import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { fieldErrors } from "@/domain/auth/schemas";
import { LISTING_STATUSES, selfProviderSchema, staffProviderSchema } from "@/domain/providers/schemas";
import { requireOnboardedUser, requireStaff } from "@/server/auth/dal";
import { createProviderByStaff, getOwnRegistration, getProviderForStaff, selfRegisterProvider, setAvailability, setListingStatus, providerEvent } from "./service";

export type ProviderFormState =
  | { status: "idle" }
  | {
      status: "error";
      message?: string;
      fields?: Record<string, string>;
      values?: Record<string, string | string[]>;
    };

function readForm(formData: FormData) {
  const str = (k: string) => {
    const v = formData.get(k);
    return typeof v === "string" ? v : undefined;
  };
  return {
    businessName: str("businessName") ?? "",
    contactName: str("contactName"),
    phone: str("phone") ?? "",
    email: str("email"),
    description: str("description"),
    serviceDetails: str("serviceDetails"),
    categories: formData.getAll("categories").filter((v): v is string => typeof v === "string"),
    subcategoryIds: formData.getAll("subcategoryIds").filter((v): v is string => typeof v === "string"),
    languages: str("languages"),
    yearsInBusiness: str("yearsInBusiness"),
    workingHours: str("workingHours"),
    baseLat: str("baseLat"),
    baseLng: str("baseLng"),
    serviceRadiusKm: str("serviceRadiusKm"),
    acceptsScheduling: str("acceptsScheduling"),
    areaSlugs: formData.getAll("areaSlugs").filter((v): v is string => typeof v === "string"),
    consent: str("consent"),
    source: str("source"),
    sourceNote: str("sourceNote"),
  };
}

function echo(raw: ReturnType<typeof readForm>): Record<string, string | string[]> {
  return Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== undefined)) as Record<string, string | string[]>;
}

/** Staff: add a provider obtained directly (with consent), from a partner, or a permitted source. */
export async function createProviderAction(_prev: ProviderFormState, formData: FormData): Promise<ProviderFormState> {
  const { user, role } = await requireStaff("/ops/providers/new");
  const raw = readForm(formData);
  const parsed = staffProviderSchema.safeParse(raw);
  if (!parsed.success)
    return {
      status: "error",
      fields: fieldErrors(parsed.error),
      values: echo(raw),
    };
  const r = await createProviderByStaff({ userId: user.id, role }, parsed.data);
  if (!r.ok)
    return {
      status: "error",
      message: r.message,
      fields: r.field ? { [r.field]: r.message } : undefined,
      values: echo(raw),
    };
  revalidatePath("/ops", "layout");
  redirect(`/ops/providers/${r.data.id}?created=1`);
}

/** A provider registers their own business. It is reviewed by SwaDe before it can appear in searches. */
export async function selfRegisterAction(_prev: ProviderFormState, formData: FormData): Promise<ProviderFormState> {
  const { user } = await requireOnboardedUser("/providers/join");
  const raw = readForm(formData);
  const parsed = selfProviderSchema.safeParse(raw);
  if (!parsed.success)
    return {
      status: "error",
      fields: fieldErrors(parsed.error),
      values: echo(raw),
    };
  const r = await selfRegisterProvider(user.id, parsed.data);
  if (!r.ok)
    return {
      status: "error",
      message: r.message,
      fields: r.field ? { [r.field]: r.message } : undefined,
      values: echo(raw),
    };
  revalidatePath("/providers", "layout");
  // Registered: manage the (pending) listing from the dashboard, which shows "Under review".
  redirect("/providers");
}

export type ListingFormState = { status: "idle" } | { status: "error"; message: string } | { status: "done" };

export async function setListingAction(_prev: ListingFormState, formData: FormData): Promise<ListingFormState> {
  const { user, role } = await requireStaff("/ops/providers");
  const id = formData.get("providerId");
  const to = formData.get("to");
  if (typeof id !== "string" || !z.uuid().safeParse(id).success) return { status: "error", message: "Provider not found." };
  if (typeof to !== "string" || !(LISTING_STATUSES as readonly string[]).includes(to))
    return { status: "error", message: "Invalid status." };
  const r = await setListingStatus({ userId: user.id, role }, id, to as (typeof LISTING_STATUSES)[number]);
  revalidatePath("/ops", "layout");
  refresh();
  return r.ok ? { status: "done" } : { status: "error", message: r.message };
}

function hoursFrom(formData: FormData): number | null | undefined {
  const h = formData.get("hours");
  if (h === "clear") return null;
  const n = Number(h);
  return Number.isInteger(n) ? n : undefined;
}

/** Staff: record that the provider just confirmed (e.g. by phone) they're available now. */
export async function setAvailabilityByStaffAction(_prev: ListingFormState, formData: FormData): Promise<ListingFormState> {
  const { user, role } = await requireStaff("/ops/providers");
  const id = formData.get("providerId");
  if (typeof id !== "string" || !z.uuid().safeParse(id).success) return { status: "error", message: "Provider not found." };
  const hours = hoursFrom(formData);
  if (hours === undefined) return { status: "error", message: "Choose how long they're available." };
  const r = await setAvailability({ userId: user.id, role }, id, hours);
  revalidatePath("/ops", "layout");
  refresh();
  return r.ok ? { status: "done" } : { status: "error", message: r.message };
}

/** Provider (signed in, owns the listing): "I'm available now" / "Not available". */
export async function setOwnAvailabilityAction(_prev: ListingFormState, formData: FormData): Promise<ListingFormState> {
  const { user } = await requireOnboardedUser("/providers/join");
  const own = await getOwnRegistration(user.id);
  if (!own) return { status: "error", message: "You haven't registered a business." };
  const hours = hoursFrom(formData);
  if (hours === undefined) return { status: "error", message: "Choose how long you're available." };
  const r = await setAvailability({ userId: user.id, role: "provider" }, own.id, hours);
  revalidatePath("/providers/join");
  refresh();
  return r.ok ? { status: "done" } : { status: "error", message: r.message };
}

/** Staff: the provider's newly added services or areas have been checked (audited). */
export async function markProfileReviewedAction(_prev: ListingFormState, formData: FormData): Promise<ListingFormState> {
  const { user, role } = await requireStaff("/ops/providers");
  const id = formData.get("providerId");
  const note = formData.get("note");
  if (typeof id !== "string" || !z.uuid().safeParse(id).success) return { status: "error", message: "Provider not found." };
  if (typeof note !== "string" || note.trim().length < 5 || note.length > 500) return { status: "error", message: "Say what you checked (5–500 characters)." };
  const p = await getProviderForStaff(id);
  if (!p) return { status: "error", message: "Provider not found." };
  await providerEvent(id, user.id, role, "profile_reviewed", { note: note.trim() });
  revalidatePath("/ops", "layout");
  refresh();
  return { status: "done" };
}
