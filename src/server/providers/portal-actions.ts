"use server";

import { refresh, revalidatePath } from "next/cache";
import { fieldErrors } from "@/domain/auth/schemas";
import { providerProfileSchema } from "@/domain/providers/portal";
import { requireOnboardedUser } from "@/server/auth/dal";
import { pauseOwnListing, resumeOwnListing, updateOwnProfile } from "./portal";

export type PortalFormState =
  | { status: "idle" }
  | { status: "error"; message?: string; fields?: Record<string, string>; values?: Record<string, string | string[]> }
  | { status: "done"; message?: string };

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};
const all = (fd: FormData, k: string) => fd.getAll(k).filter((v): v is string => typeof v === "string");

function revalidate() {
  revalidatePath("/providers", "layout");
  revalidatePath("/ops", "layout");
  refresh();
}

/** The signed-in provider edits their own profile (business name and phone go through the SwaDe team). */
export async function updateProfileAction(_prev: PortalFormState, fd: FormData): Promise<PortalFormState> {
  const { user } = await requireOnboardedUser("/providers/profile");
  const raw = {
    contactName: str(fd, "contactName"),
    email: str(fd, "email"),
    description: str(fd, "description"),
    categories: all(fd, "categories"),
    subcategoryIds: all(fd, "subcategoryIds"),
    serviceDetails: str(fd, "serviceDetails"),
    languages: str(fd, "languages"),
    yearsInBusiness: str(fd, "yearsInBusiness"),
    workingHours: str(fd, "workingHours"),
    baseLat: str(fd, "baseLat"),
    baseLng: str(fd, "baseLng"),
    serviceRadiusKm: str(fd, "serviceRadiusKm"),
    acceptsScheduling: str(fd, "acceptsScheduling"),
    areaSlugs: all(fd, "areaSlugs"),
  };
  const parsed = providerProfileSchema.safeParse(raw);
  if (!parsed.success) return { status: "error", fields: fieldErrors(parsed.error), values: raw };
  const r = await updateOwnProfile(user.id, parsed.data);
  revalidate();
  if (!r.ok) return { status: "error", message: r.message, fields: r.field ? { [r.field]: r.message } : undefined, values: raw };
  return { status: "done", message: r.message };
}

export async function pauseListingAction(_prev: PortalFormState, fd: FormData): Promise<PortalFormState> {
  const { user } = await requireOnboardedUser("/providers");
  if (str(fd, "confirm") !== "yes") return { status: "error", message: "Tick the box to confirm." };
  const r = await pauseOwnListing(user.id);
  revalidate();
  return r.ok ? { status: "done", message: r.message } : { status: "error", message: r.message };
}

export async function resumeListingAction(): Promise<PortalFormState> {
  const { user } = await requireOnboardedUser("/providers");
  const r = await resumeOwnListing(user.id);
  revalidate();
  return r.ok ? { status: "done", message: r.message } : { status: "error", message: r.message };
}
