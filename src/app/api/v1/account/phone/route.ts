import { normalizeIndianMobile } from "@/domain/auth/schemas";
import { withApiUser } from "@/server/api/auth";
import { ApiError, fail, ok, readJson, requestId } from "@/server/api/http";
import { rateLimit } from "@/server/api/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * The profile's mobile number.
 * - No body: after an SMS-verified change (Supabase Auth), copy the verified number onto the profile.
 * - `{ phone }`: save a contact number typed by the user, marked NOT verified (used while SMS
 *   verification isn't available). Refused if the account already has an SMS-verified number
 *   (that one can only be changed with a new SMS code).
 */
export async function POST(req: Request) {
  const rid = requestId(req);
  try {
    return await withApiUser(
      req,
      async (user) => {
        rateLimit(user.id, "account.phone", 10, 60 * 60_000);
        const body = (await readJson(req, 512)) as { phone?: unknown } | null;
        const supabase = await createSupabaseServerClient(); // as this user (RLS)
        if (body && typeof body.phone === "string") {
          if (user.verifiedPhone) throw new ApiError("CONFLICT", "Your number is verified. Change it with a new SMS code.");
          const phone = normalizeIndianMobile(body.phone);
          if (!phone) throw new ApiError("VALIDATION", "Enter a valid 10-digit Indian mobile number.");
          const { error } = await supabase.from("profiles").update({ phone }).eq("id", user.id);
          if (error) {
            console.error("[account] contact phone failed", error.code);
            throw new ApiError("INTERNAL", "Couldn't save your number. Please try again.");
          }
          return ok({ phone, verified: false }, rid);
        }
        if (!user.verifiedPhone) throw new ApiError("CONFLICT", "There's no verified mobile number on this account yet.");
        const { error } = await supabase.from("profiles").update({ phone: user.verifiedPhone }).eq("id", user.id);
        if (error) {
          console.error("[account] phone sync failed", error.code);
          throw new ApiError("INTERNAL", "Couldn't update your number. Please try again.");
        }
        return ok({ phone: user.verifiedPhone }, rid);
      },
      { allowNotOnboarded: true },
    );
  } catch (e) {
    return fail(e, rid);
  }
}
