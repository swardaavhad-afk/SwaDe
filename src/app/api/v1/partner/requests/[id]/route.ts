import { declineSchema, quoteInputSchema } from "@/domain/quotes/quotes";
import { withApiUser } from "@/server/api/auth";
import { ApiError, fail, ok, readJson, requestId } from "@/server/api/http";
import { asFormStrings, opOf, serviceResult, UUID } from "@/server/api/partner";
import { rateLimit } from "@/server/api/rate-limit";
import { recordResponse } from "@/server/quotes/respond";
import { ownsRequest } from "@/server/quotes/inbox";

const QUOTE_KEYS = ["priceType", "amount", "visitCharge", "scope", "materials", "timing", "exclusions", "warranty", "validDays", "notes"] as const;

/** SwaDe Partner: answer a quote request with a quote, or decline it (same rules as the website inbox). */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/partner/requests/[id]">) {
  const rid = requestId(req);
  try {
    const { id } = await ctx.params;
    return await withApiUser(req, async (user) => {
      rateLimit(user.id, "partner.write", 30, 60_000);
      if (!UUID.test(id) || !(await ownsRequest(id))) throw new ApiError("NOT_FOUND", "Request not found.");
      const body = await readJson(req, 8192);
      const op = opOf(body, ["quote", "decline"]);
      if (op === "quote") {
        const parsed = quoteInputSchema.safeParse(asFormStrings(body, QUOTE_KEYS));
        if (!parsed.success) throw new ApiError("VALIDATION", parsed.error.issues[0]?.message ?? "Check the quote.");
        const r = await recordResponse(id, { kind: "provider", userId: user.id }, { kind: "quote", quote: parsed.data });
        return ok(serviceResult(r, "Quote sent. The customer can now compare it."), rid);
      }
      const parsed = declineSchema.safeParse(asFormStrings(body, ["reason"]));
      if (!parsed.success) throw new ApiError("VALIDATION", parsed.error.issues[0]?.message ?? "Check the reason.");
      const r = await recordResponse(id, { kind: "provider", userId: user.id }, { kind: "decline", reason: parsed.data.reason });
      return ok(serviceResult(r, "Declined. The customer has been told."), rid);
    });
  } catch (e) {
    return fail(e, rid);
  }
}
