import { selfProviderSchema } from "@/domain/providers/schemas";
import { withApiUser } from "@/server/api/auth";
import { ApiError, fail, ok, readJson, requestId } from "@/server/api/http";
import { rateLimit } from "@/server/api/rate-limit";
import { getOwnRegistration, selfRegisterProvider } from "@/server/providers/service";

/**
 * SwaDe Partner: register the professional's business. Same validation and
 * service as the website's /providers/join: consent is required, the listing
 * starts "pending" and is reviewed by SwaDe before customers can see it.
 */
export async function POST(req: Request) {
  const rid = requestId(req);
  try {
    return await withApiUser(req, async (user) => {
      rateLimit(user.id, "partner.register", 5, 60 * 60_000);
      if (await getOwnRegistration(user.id)) throw new ApiError("CONFLICT", "This account already has a business on SwaDe.");
      const b = ((await readJson(req, 8192)) ?? {}) as Record<string, unknown>;
      const s = (k: string) => (typeof b[k] === "string" ? (b[k] as string) : typeof b[k] === "number" ? String(b[k]) : undefined);
      const list = (k: string) => (Array.isArray(b[k]) ? (b[k] as unknown[]).filter((v): v is string => typeof v === "string") : []);
      const parsed = selfProviderSchema.safeParse({
        businessName: s("businessName"),
        description: s("description"),
        contactName: s("contactName"),
        phone: s("phone"),
        email: s("email"),
        categories: list("categories"),
        subcategoryIds: list("subcategoryIds"),
        serviceDetails: s("serviceDetails"),
        languages: s("languages"),
        yearsInBusiness: s("yearsInBusiness"),
        workingHours: s("workingHours"),
        baseLat: s("baseLat"),
        baseLng: s("baseLng"),
        serviceRadiusKm: s("serviceRadiusKm"),
        acceptsScheduling: b.acceptsScheduling === true ? "yes" : undefined,
        areaSlugs: list("areaSlugs"),
        consent: b.consent === true ? "yes" : undefined,
      });
      if (!parsed.success) throw new ApiError("VALIDATION", parsed.error.issues[0]?.message ?? "Check the details.");
      const r = await selfRegisterProvider(user.id, parsed.data);
      if (!r.ok) throw new ApiError(r.field === "phone" ? "CONFLICT" : "VALIDATION", r.message);
      return ok({ id: r.data.id, listingStatus: "pending", message: "Registered. SwaDe reviews new businesses before customers can see them." }, rid, 201);
    });
  } catch (e) {
    return fail(e, rid);
  }
}
