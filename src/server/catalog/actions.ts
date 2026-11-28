"use server";

import { refresh, revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOnboardedUser, requireStaff } from "@/server/auth/dal";
import { requestProviders, setDemandStatus } from "@/server/demand/service";
import { addArea, addSubcategory, setCategoryActive } from "./service";

export type SimpleFormState = { status: "idle" } | { status: "error"; message: string } | { status: "done"; message?: string };

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};

/** Admins only: catalog and areas shape what SwaDe offers. */
async function requireAdmin() {
  const staff = await requireStaff("/ops/catalog");
  if (staff.role !== "admin") return null;
  return staff;
}

export async function addAreaAction(_prev: SimpleFormState, fd: FormData): Promise<SimpleFormState> {
  if (!(await requireAdmin())) return { status: "error", message: "Only admins can change areas." };
  const lat = str(fd, "centerLat").trim();
  const lng = str(fd, "centerLng").trim();
  if (Boolean(lat) !== Boolean(lng)) return { status: "error", message: "Enter both latitude and longitude, or neither." };
  const radius = str(fd, "radiusKm").trim();
  const r = await addArea({
    locality: str(fd, "locality"),
    city: str(fd, "city"),
    state: str(fd, "state"),
    center: lat && lng ? { lat: Number(lat), lng: Number(lng) } : null,
    radiusKm: radius ? Number(radius) : undefined,
  });
  revalidatePath("/ops", "layout");
  refresh();
  return r.ok ? { status: "done", message: "Area added." } : { status: "error", message: r.message };
}

export async function setCategoryActiveAction(_prev: SimpleFormState, fd: FormData): Promise<SimpleFormState> {
  if (!(await requireAdmin())) return { status: "error", message: "Only admins can change the catalog." };
  const id = str(fd, "categoryId");
  if (!/^[a-z_]{2,40}$/.test(id)) return { status: "error", message: "Unknown category." };
  const r = await setCategoryActive(id, str(fd, "active") === "true");
  revalidatePath("/ops", "layout");
  refresh();
  return r.ok ? { status: "done" } : { status: "error", message: r.message };
}

export async function addSubcategoryAction(_prev: SimpleFormState, fd: FormData): Promise<SimpleFormState> {
  if (!(await requireAdmin())) return { status: "error", message: "Only admins can change the catalog." };
  const id = str(fd, "categoryId");
  if (!/^[a-z_]{2,40}$/.test(id)) return { status: "error", message: "Unknown category." };
  const r = await addSubcategory(id, str(fd, "label"));
  revalidatePath("/ops", "layout");
  refresh();
  return r.ok ? { status: "done", message: "Added." } : { status: "error", message: r.message };
}

export async function setDemandStatusAction(_prev: SimpleFormState, fd: FormData): Promise<SimpleFormState> {
  await requireStaff("/ops/demand");
  const ids = str(fd, "ids").split(",").filter((x) => z.uuid().safeParse(x).success);
  const status = str(fd, "status");
  if (status !== "recruiting" && status !== "fulfilled" && status !== "closed") return { status: "error", message: "Invalid status." };
  const ok = await setDemandStatus(ids, status);
  revalidatePath("/ops", "layout");
  refresh();
  return ok ? { status: "done" } : { status: "error", message: "Couldn't update." };
}

/** Customer: ask SwaDe to find providers for this task (genuine acquisition request). */
export async function requestProvidersAction(_prev: SimpleFormState, fd: FormData): Promise<SimpleFormState> {
  const { user } = await requireOnboardedUser("/app");
  const taskId = str(fd, "taskId");
  if (!z.uuid().safeParse(taskId).success) return { status: "error", message: "We couldn't find that task." };
  const r = await requestProviders(user.id, taskId);
  revalidatePath("/app", "layout");
  refresh();
  if (!r.ok) return { status: "error", message: r.message };
  return { status: "done", message: r.already ? "You've already asked. SwaDe is on it." : "Request noted." };
}
