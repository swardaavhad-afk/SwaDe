import { withApiUser } from "@/server/api/auth";
import { fail, ok, requestId } from "@/server/api/http";
import { rateLimit } from "@/server/api/rate-limit";
import { loadOwnProfile, providerDashboard } from "@/server/providers/portal";

/** SwaDe Partner: the signed-in professional's business (or null if not registered) and live counts. */
export async function GET(req: Request) {
  const rid = requestId(req);
  try {
    return await withApiUser(req, async (user) => {
      rateLimit(user.id, "partner.read", 60, 60_000);
      const own = await loadOwnProfile(user.id);
      if (!own) return ok({ registered: false, business: null, counts: null }, rid);
      const p = own.provider;
      const now = Date.now();
      const counts = await providerDashboard(p.id);
      return ok(
        {
          registered: true,
          business: {
            id: p.id,
            name: p.business_name,
            listingStatus: p.listing_status,
            verificationStatus: p.verification_status,
            canResume: own.canResume,
            availableUntil: p.available_until && Date.parse(p.available_until) > now ? p.available_until : null,
            services: own.profile.categories,
            serviceRadiusKm: p.service_radius_km,
            hasBaseLocation: p.base_lat !== null && p.base_lng !== null,
          },
          counts: {
            quoteRequestsToAnswer: counts.quoteRequestsToAnswer,
            bookingRequestsToAnswer: counts.bookingRequestsToAnswer,
            activeJobs: counts.activeJobs,
            openIssues: counts.openIssues,
            nextVisit: counts.nextVisit,
          },
        },
        rid,
      );
    });
  } catch (e) {
    return fail(e, rid);
  }
}
