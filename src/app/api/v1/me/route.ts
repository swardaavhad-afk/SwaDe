import { withApiUser } from "@/server/api/auth";
import { fail, ok, requestId } from "@/server/api/http";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** The signed-in user (validates the app's session) and whether account setup is finished. */
export async function GET(req: Request) {
  const rid = requestId(req);
  try {
    return await withApiUser(
      req,
      async (user) => {
        // The number on the profile (may be typed, not verified); `phone` is only the SMS-verified one.
        const supabase = await createSupabaseServerClient();
        const { data: p } = await supabase.from("profiles").select("phone").eq("id", user.id).maybeSingle();
        return ok({ id: user.id, fullName: user.fullName, role: user.role, onboarded: user.onboarded, phone: user.verifiedPhone, contactPhone: p?.phone ?? null }, rid);
      },
      { allowNotOnboarded: true },
    );
  } catch (e) {
    return fail(e, rid);
  }
}
