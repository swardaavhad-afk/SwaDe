import { withApiUser } from "@/server/api/auth";
import { fail, ok, readJson, requestId } from "@/server/api/http";
import { opOf, serviceResult } from "@/server/api/partner";
import { rateLimit } from "@/server/api/rate-limit";
import { pauseOwnListing, resumeOwnListing } from "@/server/providers/portal";

/** SwaDe Partner: pause the listing (stop new requests) or resume it, as on the website dashboard. */
export async function POST(req: Request) {
  const rid = requestId(req);
  try {
    return await withApiUser(req, async (user) => {
      rateLimit(user.id, "partner.write", 30, 60_000);
      const op = opOf(await readJson(req, 256), ["pause", "resume"]);
      const r = op === "pause" ? await pauseOwnListing(user.id) : await resumeOwnListing(user.id);
      return ok(serviceResult(r, op === "pause" ? "Paused. You won't get new requests." : "Resumed. Customers can find you again."), rid);
    });
  } catch (e) {
    return fail(e, rid);
  }
}
