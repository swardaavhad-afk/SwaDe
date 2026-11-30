import { withApiUser } from "@/server/api/auth";
import { fail, ok, requestId } from "@/server/api/http";

/** The signed-in user (validates the app's session). */
export async function GET(req: Request) {
  const rid = requestId(req);
  try {
    return await withApiUser(req, async (user) => ok({ id: user.id, fullName: user.fullName, role: user.role }, rid));
  } catch (e) {
    return fail(e, rid);
  }
}
