import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withApiUser } from "@/server/api/auth";
import { ApiError, fail, ok, readJson, requestId } from "@/server/api/http";
import { idempotent } from "@/server/api/idempotency";
import { rateLimit } from "@/server/api/rate-limit";
import { customerOwnsBooking } from "@/server/bookings/access";
import { customerCancelBooking } from "@/server/bookings/lifecycle";
import { bookingToken } from "@/server/voice/confirm";

const body = z.object({
  confirmToken: z.string().min(16).max(64),
  /** Cancelling is high risk: the user confirmed on screen. */
  acknowledge: z.literal(true, { message: "Confirm on screen to cancel." }),
  reason: z.string().trim().max(300).optional(),
  requestId: z.string(),
});

/** Customer cancels their booking (existing lifecycle: free, recorded approval, provider told). */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/bookings/[id]/cancel">) {
  const rid = requestId(req);
  try {
    return await withApiUser(req, async (user) => {
      rateLimit(user.id, "bookings.write", 10, 60_000);
      const { id } = await ctx.params;
      if (!z.uuid().safeParse(id).success || !(await customerOwnsBooking(id))) throw new ApiError("NOT_FOUND", "We couldn't find that booking.");
      const parsed = body.safeParse(await readJson(req));
      if (!parsed.success) throw new ApiError("CONFIRMATION_REQUIRED", parsed.error.issues[0]?.message ?? "Confirm on screen to cancel.");
      const b = parsed.data;
      const { result } = await idempotent(user.id, b.requestId, `bookings.cancel:${id}`, async () => {
        const supabase = await createSupabaseServerClient();
        const { data: bk } = await supabase.from("bookings").select("id, status, scheduled_for, proposed_for").eq("id", id).maybeSingle();
        if (!bk || bookingToken("cancel_booking", bk) !== b.confirmToken) {
          throw new ApiError("CONFLICT", "This booking changed. Check the latest details and try again.");
        }
        const r = await customerCancelBooking(user.id, id, b.reason || null);
        if (!r.ok) throw new ApiError("CONFLICT", r.message);
        return { ok: true };
      });
      return ok(result, rid);
    });
  } catch (e) {
    return fail(e, rid);
  }
}
