import { withApiUser } from "@/server/api/auth";
import { fail, ok, requestId } from "@/server/api/http";
import { rateLimit } from "@/server/api/rate-limit";
import { listCategories } from "@/server/catalog/service";

/** Services SwaDe currently lists providers for (the app's home screen tiles). */
export async function GET(req: Request) {
  const rid = requestId(req);
  try {
    return await withApiUser(req, async (user) => {
      rateLimit(user.id, "catalog.read", 30, 60_000);
      const cats = await listCategories({ activeOnly: true });
      return ok({ services: cats.map((c) => ({ id: c.id, label: c.label, description: c.description })) }, rid);
    });
  } catch (e) {
    return fail(e, rid);
  }
}
