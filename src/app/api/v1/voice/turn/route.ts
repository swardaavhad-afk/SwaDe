import { z } from "zod";
import { resolveLocale } from "@/domain/voice/voice";
import { withApiUser } from "@/server/api/auth";
import { ApiError, fail, ok, readJson, requestId } from "@/server/api/http";
import { idempotent } from "@/server/api/idempotency";
import { rateLimit } from "@/server/api/rate-limit";
import { voiceTurn } from "@/server/voice/service";

const body = z.object({
  /** The transcript (from on-device speech recognition) or typed text. Never audio. */
  text: z.string().trim().min(1, "Say or type something.").max(1000),
  taskId: z.uuid().nullable().optional(),
  expectingField: z.enum(["location", "timing", "scope", "pickup_address", "drop_address", "budget"]).nullable().optional(),
  locale: z.string().max(10).optional(),
  /** Client-generated id: a retry with the same id replays the first answer instead of acting twice. */
  requestId: z.string(),
});

/**
 * One Hey SwaDe turn. Uses the shared task engine and read queries through
 * src/server/voice/service.ts; never executes consequential actions (those
 * come back as a pendingAction to confirm via the approvals/bookings routes).
 * Transcripts are not logged.
 */
export async function POST(req: Request) {
  const rid = requestId(req);
  try {
    return await withApiUser(req, async (user) => {
      rateLimit(user.id, "voice.turn", 20, 60_000);
      const parsed = body.safeParse(await readJson(req));
      if (!parsed.success) throw new ApiError("VALIDATION", parsed.error.issues[0]?.message ?? "Invalid request.");
      const b = parsed.data;
      const { result, replayed } = await idempotent(user.id, b.requestId, "voice.turn", () =>
        voiceTurn(user.id, { text: b.text, taskId: b.taskId ?? null, expectingField: b.expectingField ?? null, locale: resolveLocale(b.locale) }),
      );
      return ok({ ...result, replayed }, rid);
    });
  } catch (e) {
    return fail(e, rid);
  }
}
