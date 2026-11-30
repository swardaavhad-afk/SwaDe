import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withApiUser } from "@/server/api/auth";
import { ApiError, fail, ok, readJson, requestId } from "@/server/api/http";
import { idempotent } from "@/server/api/idempotency";
import { rateLimit } from "@/server/api/rate-limit";
import { customerOwnsBooking } from "@/server/bookings/access";
import { respondToProposal } from "@/server/bookings/lifecycle";
import { bookingToken } from "@/server/voice/confirm";

const body = z.object({
  accept: z.boolean(),
  confirmToken: z.string().min(16).max(64),
  /** Accepting a new time changes the booking: confirmed on screen. */
  acknowledge: z.boolean().optional(),
  requestId: z.string(),
});

/** Customer accepts the provider's proposed time or keeps the original (existing lifecycle). */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/bookings/[id]/proposal">) {
  const rid = requestId(req);
  try {
    return await withApiUser(req, async (user) => {
      rateLimit(user.id, "bookings.write", 10, 60_000);
      const { id } = await ctx.params;
      if (!z.uuid().safeParse(id).success || !(await customerOwnsBooking(id))) throw new ApiError("NOT_FOUND", "We couldn't find that booking.");
      const parsed = body.safeParse(await readJson(req));
      if (!parsed.success) throw new ApiError("VALIDATION", parsed.error.issues[0]?.message ?? "Invalid request.");
      const b = parsed.data;
      if (b.accept && b.acknowledge !== true) throw new ApiError("CONFIRMATION_REQUIRED", "Confirm the new time on screen.");
      const { result } = await idempotent(user.id, b.requestId, `bookings.proposal:${id}`, async () => {
        const supabase = await createSupabaseServerClient();
        const { data: bk } = await supabase.from("bookings").select("id, status, scheduled_for, proposed_for").eq("id", id).maybeSingle();
        if (!bk || bookingToken("accept_time", bk) !== b.confirmToken) {
          throw new ApiError("CONFLICT", "This booking changed. Check the latest details and try again.");
        }
        const r = await respondToProposal(user.id, id, b.accept);
        if (!r.ok) throw new ApiError("CONFLICT", r.message);
        return { ok: true, accepted: b.accept };
      });
      return ok(result, rid);
    });
  } catch (e) {
    return fail(e, rid);
  }
}
