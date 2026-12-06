import { bookingDeclineSchema, cancelBookingSchema, confirmBookingSchema, markDoneSchema, proposeTimeSchema } from "@/domain/bookings/bookings";
import { withApiUser } from "@/server/api/auth";
import { ApiError, fail, ok, readJson, requestId } from "@/server/api/http";
import { asFormStrings, opOf, serviceResult, UUID } from "@/server/api/partner";
import { rateLimit } from "@/server/api/rate-limit";
import { providerOwnsBooking } from "@/server/bookings/access";
import {
  confirmBooking,
  declineBooking,
  markBookingDone,
  proposeNewTime,
  providerCancelBooking,
  startBooking,
  type ProviderSide,
} from "@/server/bookings/lifecycle";

const OPS = ["confirm", "decline", "start", "done", "propose", "cancel"] as const;

function check<T>(r: { success: true; data: T } | { success: false; error: { issues: { message: string }[] } }): T {
  if (!r.success) throw new ApiError("VALIDATION", r.error.issues[0]?.message ?? "Check the details.");
  return r.data;
}

/**
 * SwaDe Partner: act on a booking (confirm with a visit time, decline, start,
 * mark done with the final price, propose a new time, cancel). The same
 * lifecycle services as the website; the database enforces the status machine,
 * so a booking can only be accepted once.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/partner/bookings/[id]">) {
  const rid = requestId(req);
  try {
    const { id } = await ctx.params;
    return await withApiUser(req, async (user) => {
      rateLimit(user.id, "partner.write", 30, 60_000);
      if (!UUID.test(id) || !(await providerOwnsBooking(id))) throw new ApiError("NOT_FOUND", "Booking not found.");
      const body = await readJson(req, 4096);
      const op = opOf(body, OPS);
      const side: ProviderSide = { kind: "provider", userId: user.id };
      switch (op) {
        case "confirm": {
          const d = check(confirmBookingSchema().safeParse(asFormStrings(body, ["scheduledFor", "note"])));
          return ok(serviceResult(await confirmBooking(id, side, d), "Booking confirmed. The customer has been told."), rid);
        }
        case "decline": {
          const d = check(bookingDeclineSchema.safeParse(asFormStrings(body, ["reason"])));
          return ok(serviceResult(await declineBooking(id, side, d.reason), "Declined. The customer has been told."), rid);
        }
        case "start":
          return ok(serviceResult(await startBooking(id, side), "Marked as started."), rid);
        case "done": {
          const d = check(markDoneSchema.safeParse(asFormStrings(body, ["finalAmount"])));
          return ok(serviceResult(await markBookingDone(id, side, d.finalAmount), "Marked as done. The customer will confirm."), rid);
        }
        case "propose": {
          const d = check(proposeTimeSchema().safeParse(asFormStrings(body, ["proposedFor", "note"])));
          return ok(serviceResult(await proposeNewTime(id, side, d), "New time proposed. The customer will accept it or keep the original."), rid);
        }
        default: {
          const raw = body as Record<string, unknown>;
          if (raw.confirm !== true) throw new ApiError("VALIDATION", "Confirm that you want to cancel this booking.");
          const d = check(cancelBookingSchema.safeParse(asFormStrings(body, ["reason"])));
          return ok(serviceResult(await providerCancelBooking(id, side, d.reason), "Booking cancelled. The customer has been told."), rid);
        }
      }
    });
  } catch (e) {
    return fail(e, rid);
  }
}
