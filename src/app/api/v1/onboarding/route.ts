import { onboardingSchema } from "@/domain/auth/schemas";
import { withApiUser } from "@/server/api/auth";
import { ApiError, fail, ok, readJson, requestId } from "@/server/api/http";
import { rateLimit } from "@/server/api/rate-limit";
import { saveOnboarding } from "@/server/auth/onboarding";

/**
 * Account setup from the native app (same validation and storage as the website's
 * onboarding form). Allowed before onboarding is finished, obviously.
 */
export async function POST(req: Request) {
  const rid = requestId(req);
  try {
    return await withApiUser(
      req,
      async (user) => {
        rateLimit(user.id, "onboarding", 10, 60 * 60_000);
        const body = await readJson(req, 4096);
        const raw = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
        // The app sends plain JSON; map it onto the website form's field shapes.
        const parsed = onboardingSchema.safeParse({
          fullName: raw.fullName,
          // A number verified by SMS code wins over a typed one.
          phone: user.verifiedPhone ?? (typeof raw.phone === "string" && raw.phone.trim() ? raw.phone : undefined),
          preferredLanguage: raw.preferredLanguage ?? "en",
          city: raw.city,
        });
        if (!parsed.success) throw new ApiError("VALIDATION", parsed.error.issues[0]?.message ?? "Check your details.");
        if (raw.acceptTerms !== true) throw new ApiError("VALIDATION", "Please agree to the terms and privacy policy to continue.");
        const saved = await saveOnboarding(user.id, parsed.data);
        if (!saved.ok) throw new ApiError("INTERNAL", saved.message);
        return ok({ ok: true }, rid);
      },
      { allowNotOnboarded: true },
    );
  } catch (e) {
    return fail(e, rid);
  }
}
