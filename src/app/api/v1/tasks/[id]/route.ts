import { customerBookingLabel, formatIst, priceLine } from "@/domain/bookings/bookings";
import { CATEGORY_LABELS, STATUS_LABELS } from "@/domain/issues/issues";
import { requestStatusLabel } from "@/domain/quotes/quotes";
import { TASK_STATE_LABELS } from "@/domain/tasks/states";
import { withApiUser } from "@/server/api/auth";
import { ApiError, fail, ok, requestId } from "@/server/api/http";
import { rateLimit } from "@/server/api/rate-limit";
import { issuesForTask } from "@/server/issues/queries";
import { getMyTask } from "@/server/tasks/queries";
import { describeTask } from "@/server/voice/service";

/** One task, summarised for the app: state, what SwaDe would say, plan, requests, quotes, booking, issues. */
export async function GET(req: Request, ctx: RouteContext<"/api/v1/tasks/[id]">) {
  const rid = requestId(req);
  try {
    return await withApiUser(req, async (user) => {
      rateLimit(user.id, "tasks.read", 60, 60_000);
      const { id } = await ctx.params;
      const d = await getMyTask(id); // RLS; null for malformed ids and other users' tasks
      if (!d) throw new ApiError("NOT_FOUND", "We couldn't find that task.");
      const said = describeTask(d);
      const issues = await issuesForTask(d.task.id);
      return ok(
        {
          task: { id: d.task.id, title: d.task.title, state: d.task.state, stateLabel: TASK_STATE_LABELS[d.task.state], createdAt: d.task.created_at },
          summary: said.reply,
          expectingField: said.expectingField,
          pendingAction: said.pendingAction,
          handoff: said.handoff,
          plan: d.plan ? d.plan.steps.map((s) => ({ title: s.title, status: s.status, availability: s.availability })) : [],
          requests: d.quoteRequests.map((r) => ({
            provider: r.provider_name,
            status: requestStatusLabel({ status: r.status, channel: r.channel, sentAt: r.sent_at, expiresAt: r.expires_at }).text,
          })),
          quotes: d.quotations.map((q) => ({
            provider: q.provider_name,
            price: priceLine({ priceType: q.price_type, amountMinor: q.amount_minor === null ? null : Number(q.amount_minor), visitChargeMinor: q.visit_charge_minor === null ? null : Number(q.visit_charge_minor) }),
            scope: q.scope,
          })),
          bookings: d.bookings.map((b) => ({
            id: b.id,
            provider: b.provider_name,
            status: customerBookingLabel({ status: b.status, channel: b.channel, expiresAt: b.expires_at, cancelledBy: b.cancelled_by }).text,
            visit: b.scheduled_for ? formatIst(b.scheduled_for) : null,
            proposed: b.proposed_for ? formatIst(b.proposed_for) : null,
          })),
          issues: issues.map((i) => ({ id: i.id, summary: i.summary, category: CATEGORY_LABELS[i.category], status: STATUS_LABELS[i.status as keyof typeof STATUS_LABELS] })),
        },
        rid,
      );
    });
  } catch (e) {
    return fail(e, rid);
  }
}
