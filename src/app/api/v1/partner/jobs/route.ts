import { isActive as isBookingActive } from "@/domain/bookings/bookings";
import { withApiUser } from "@/server/api/auth";
import { fail, ok, requestId } from "@/server/api/http";
import { rateLimit } from "@/server/api/rate-limit";
import { loadProviderBookings } from "@/server/bookings/inbox";
import { loadInbox } from "@/server/quotes/inbox";

/**
 * SwaDe Partner: quote requests and bookings for the signed-in professional's
 * business, read under RLS with their own token (no customer identity; contact
 * details appear only once a booking is confirmed or in progress, as on the website).
 */
export async function GET(req: Request) {
  const rid = requestId(req);
  try {
    return await withApiUser(req, async (user) => {
      rateLimit(user.id, "partner.read", 60, 60_000);
      const inbox = await loadInbox();
      const bookings = await loadProviderBookings(inbox.providerIds);
      const quoted = new Set(inbox.quotes.map((q) => q.request_id));
      const now = new Date();
      return ok(
        {
          requests: inbox.requests.map((r) => ({
            id: r.id,
            brief: r.brief,
            status: r.status,
            answered: quoted.has(r.id) || r.status === "declined",
            expiresAt: r.expires_at,
            createdAt: r.created_at,
          })),
          bookings: bookings.map(({ booking: b, brief, contact }) => ({
            id: b.id,
            status: b.status,
            active: isBookingActive({ status: b.status, expiresAt: b.expires_at }, now),
            brief,
            priceType: b.price_type,
            approvedAmountMinor: b.approved_amount_minor,
            visitChargeMinor: b.visit_charge_minor,
            preferredTime: b.preferred_time,
            scheduledFor: b.scheduled_for,
            proposedFor: b.proposed_for,
            finalAmountMinor: b.final_amount_minor,
            providerDone: Boolean(b.provider_done_at),
            expiresAt: b.expires_at,
            createdAt: b.created_at,
            contact,
          })),
        },
        rid,
      );
    });
  } catch (e) {
    return fail(e, rid);
  }
}
