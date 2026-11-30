import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withApiUser } from "@/server/api/auth";
import { ApiError, fail, ok, readJson, requestId } from "@/server/api/http";
import { idempotent } from "@/server/api/idempotency";
import { rateLimit } from "@/server/api/rate-limit";
import { decideApproval } from "@/server/approvals/service";
import { approvalToken } from "@/server/voice/confirm";

const body = z.object({
  decision: z.enum(["approve", "decline"]),
  /** From the pendingAction the user was shown: binds the decision to that exact approval and state. */
  confirmToken: z.string().min(16).max(64),
  /** How the user confirmed. High-risk approvals can't be approved by voice. */
  via: z.enum(["tap", "voice"]),
  /** High risk: the user ticked "I understand" on screen. */
  acknowledgeHighRisk: z.boolean().optional(),
  requestId: z.string(),
});

/**
 * Approve or decline a pending approval from the app. Uses the existing
 * approvals service (single use, expiry and scope enforced by the database,
 * then the audited execution engine). Extra native-client safeguards:
 * the confirmation token must match the approval as shown (stale or replayed
 * confirmations fail), and high-risk approvals need an on-screen tap with the
 * explicit acknowledgement, never a spoken "yes".
 */
export async function POST(req: Request, ctx: RouteContext<"/api/v1/approvals/[id]/decide">) {
  const rid = requestId(req);
  try {
    return await withApiUser(req, async (user) => {
      rateLimit(user.id, "approvals.decide", 10, 60_000);
      const { id } = await ctx.params;
      if (!z.uuid().safeParse(id).success) throw new ApiError("NOT_FOUND", "We couldn't find that approval.");
      const parsed = body.safeParse(await readJson(req));
      if (!parsed.success) throw new ApiError("VALIDATION", parsed.error.issues[0]?.message ?? "Invalid request.");
      const b = parsed.data;
      const { result } = await idempotent(user.id, b.requestId, `approvals.decide:${id}`, async () => {
        const supabase = await createSupabaseServerClient();
        const { data: a } = await supabase.from("task_approvals").select("id, status, summary, expires_at, risk").eq("id", id).maybeSingle(); // RLS: own
        if (!a) throw new ApiError("NOT_FOUND", "We couldn't find that approval.");
        if (approvalToken(a) !== b.confirmToken) {
          throw new ApiError("CONFLICT", "This request changed or was already decided. Check the latest details and try again.");
        }
        if (b.decision === "approve" && a.risk === "high" && (b.via !== "tap" || b.acknowledgeHighRisk !== true)) {
          throw new ApiError("CONFIRMATION_REQUIRED", "This needs your confirmation on screen.");
        }
        const r = await decideApproval(user.id, id, b.decision);
        if (!r.ok) throw new ApiError(r.code === "NOT_FOUND" ? "NOT_FOUND" : "CONFLICT", r.message);
        return { ok: true, decision: b.decision };
      });
      return ok(result, rid);
    });
  } catch (e) {
    return fail(e, rid);
  }
}
