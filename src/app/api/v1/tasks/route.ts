import { TASK_STATE_LABELS, TERMINAL_STATES } from "@/domain/tasks/states";
import { withApiUser } from "@/server/api/auth";
import { fail, ok, requestId } from "@/server/api/http";
import { rateLimit } from "@/server/api/rate-limit";
import { listMyTasks } from "@/server/tasks/queries";

/** The user's tasks (RLS: their own), newest activity first. */
export async function GET(req: Request) {
  const rid = requestId(req);
  try {
    return await withApiUser(req, async (user) => {
      rateLimit(user.id, "tasks.read", 60, 60_000);
      const tasks = await listMyTasks();
      return ok(
        {
          tasks: [...tasks]
            .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
            .map((t) => ({ id: t.id, title: t.title, state: t.state, stateLabel: TASK_STATE_LABELS[t.state], open: !TERMINAL_STATES.has(t.state), updatedAt: t.updated_at })),
        },
        rid,
      );
    });
  } catch (e) {
    return fail(e, rid);
  }
}
