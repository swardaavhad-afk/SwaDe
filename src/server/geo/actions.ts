"use server";

import { refresh, revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOnboardedUser } from "@/server/auth/dal";
import { setServiceLocation, widenSearch } from "./location";

export type LocationFormState = { status: "idle" } | { status: "error"; message: string } | { status: "done" };

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};

const pointSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  source: z.enum(["device", "map_pin"]),
});

const placeSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  label: z.string().min(2).max(160),
});

/** Set where the service is needed: device location, a map pin, a searched place or an area (approximate). */
export async function setLocationAction(_prev: LocationFormState, fd: FormData): Promise<LocationFormState> {
  const { user } = await requireOnboardedUser("/app");
  const taskId = str(fd, "taskId");
  if (!z.uuid().safeParse(taskId).success) return { status: "error", message: "We couldn't find that task." };
  const areaSlug = str(fd, "areaSlug");
  const placeLabel = str(fd, "placeLabel").trim();
  let r;
  if (placeLabel) {
    const p = placeSchema.safeParse({ lat: str(fd, "lat"), lng: str(fd, "lng"), label: placeLabel });
    if (!p.success || !str(fd, "lat") || !str(fd, "lng")) return { status: "error", message: "That place isn't valid. Search again." };
    r = await setServiceLocation(user.id, taskId, { kind: "place", point: { lat: p.data.lat, lng: p.data.lng }, label: p.data.label });
  } else if (areaSlug) {
    if (!/^[a-z0-9-]{2,60}$/.test(areaSlug)) return { status: "error", message: "Choose an area from the list." };
    r = await setServiceLocation(user.id, taskId, { kind: "area", areaSlug });
  } else {
    const p = pointSchema.safeParse({
      lat: str(fd, "lat"),
      lng: str(fd, "lng"),
      source: str(fd, "source"),
    });
    if (!p.success || !str(fd, "lat") || !str(fd, "lng")) return { status: "error", message: "That location isn't valid." };
    r = await setServiceLocation(user.id, taskId, {
      kind: "point",
      point: { lat: p.data.lat, lng: p.data.lng },
      source: p.data.source,
    });
  }
  revalidatePath("/app", "layout");
  refresh();
  return r.ok ? { status: "done" } : { status: "error", message: r.message };
}

/** Widen the nearby search to the maximum radius (50 km). */
export async function widenSearchAction(_prev: LocationFormState, fd: FormData): Promise<LocationFormState> {
  const { user } = await requireOnboardedUser("/app");
  const taskId = str(fd, "taskId");
  if (!z.uuid().safeParse(taskId).success) return { status: "error", message: "We couldn't find that task." };
  const r = await widenSearch(user.id, taskId);
  revalidatePath("/app", "layout");
  refresh();
  return r.ok ? { status: "done" } : { status: "error", message: r.message };
}
