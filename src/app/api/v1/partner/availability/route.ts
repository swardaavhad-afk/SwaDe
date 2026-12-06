import { withApiUser } from "@/server/api/auth";
import { ApiError, fail, ok, readJson, requestId } from "@/server/api/http";
import { serviceResult } from "@/server/api/partner";
import { rateLimit } from "@/server/api/rate-limit";
import { getOwnRegistration, setAvailability } from "@/server/providers/service";

/** SwaDe Partner: "I'm available now" for N hours (1, 2, 4, 8) or { hours: null } to go off duty. */
export async function POST(req: Request) {
  const rid = requestId(req);
  try {
    return await withApiUser(req, async (user) => {
      rateLimit(user.id, "partner.write", 30, 60_000);
      const own = await getOwnRegistration(user.id);
      if (!own) throw new ApiError("NOT_FOUND", "You haven't registered a business yet.");
      const body = (await readJson(req, 512)) as { hours?: unknown } | null;
      const h = body?.hours;
      if (h !== null && !(typeof h === "number" && Number.isInteger(h))) throw new ApiError("VALIDATION", "Choose how long you're available.");
      const r = await setAvailability({ userId: user.id, role: "provider" }, own.id, h);
      return ok(serviceResult(r, h === null ? "You're shown as not available now." : `You're shown as available for ${h} hour${h === 1 ? "" : "s"}.`), rid);
    });
  } catch (e) {
    return fail(e, rid);
  }
}
