import "server-only";
import { REQUEST_TTL_HOURS } from "@/domain/quotes/quotes";
import { notify, staffIds } from "@/server/notifications/notify";
import { systemWriter } from "@/server/system/admin-client";
import { transitionPath } from "@/server/tasks/transitions";

/**
 * Persist an approved dispatch (called by the execution engine after the
 * user's approval was checked). One request per approved provider:
 * - provider has a SwaDe account → delivered to their inbox (status "sent");
 * - otherwise → queued for a SwaDe team member to contact them (assisted).
 * The database refuses any request the approval doesn't cover.
 */
export async function dispatchQuoteRequests(params: {
  userId: string;
  taskId: string;
  approvalId: string;
  categoryId: string | null;
  providers: { id: string; name: string }[];
  brief: string;
}): Promise<{ inbox: string[]; assisted: string[]; skipped: string[] }> {
  const admin = systemWriter();
  const ids = params.providers.map((p) => p.id);
  // System decision (who can receive in-app): read only what's needed.
  const { data: rows } = await admin.from("providers").select("id, owner_user_id, listing_status").in("id", ids);
  const byId = new Map((rows ?? []).map((r) => [r.id, r]));
  const expires = new Date(Date.now() + REQUEST_TTL_HOURS * 3600_000).toISOString();
  const inbox: string[] = [];
  const assisted: string[] = [];
  const skipped: string[] = [];
  const inserts = [];
  for (const p of params.providers) {
    const row = byId.get(p.id);
    if (!row || row.listing_status !== "listed") {
      skipped.push(p.name); // unlisted since the search: not contacted
      continue;
    }
    const channel = row.owner_user_id ? ("provider_inbox" as const) : ("assisted" as const);
    (channel === "provider_inbox" ? inbox : assisted).push(p.name);
    inserts.push({
      task_id: params.taskId,
      user_id: params.userId,
      provider_id: p.id,
      approval_id: params.approvalId,
      provider_name: p.name,
      brief: params.brief,
      category_id: params.categoryId,
      channel,
      status: channel === "provider_inbox" ? ("sent" as const) : ("queued" as const),
      expires_at: expires,
    });
  }
  if (inserts.length === 0) throw new Error("no listed providers to contact");
  const { error } = await admin.from("quote_requests").insert(inserts); // one statement: all or nothing
  if (error) throw new Error(`dispatch insert failed: ${error.code}`);
  // Tell whoever acts for each provider (job-level facts only, never the customer).
  const owners = params.providers
    .map((p) => byId.get(p.id))
    .filter((r): r is NonNullable<typeof r> => Boolean(r?.owner_user_id && r.listing_status === "listed"));
  await notify(
    owners.map((r) => ({
      userId: r.owner_user_id!,
      kind: "quote_request",
      title: "New quote request",
      body: `A customer asked for a quote. Reply within ${REQUEST_TTL_HOURS} hours.`,
      link: "/providers/inbox",
    })),
  );
  if (assisted.length) {
    const staff = await staffIds();
    await notify(
      staff.map((userId) => ({
        userId,
        kind: "dispatch_quote_request",
        title: `Call ${assisted.length} provider${assisted.length === 1 ? "" : "s"} for a quote`,
        body: `${assisted.join(", ")} ${assisted.length === 1 ? "doesn't" : "don't"} use the SwaDe app. Read them the brief and record their reply.`,
        link: "/ops/dispatch",
      })),
    );
  }
  return { inbox, assisted, skipped };
}

function names(list: string[]): string {
  return list.length <= 2 ? list.join(" and ") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
}

/** After the send step is done: move the task on, start collecting, tell the user plainly. */
export async function afterDispatch(params: {
  userId: string;
  taskId: string;
  planId: string;
  result: { inbox: string[]; assisted: string[]; skipped: string[] };
}) {
  const admin = systemWriter();
  const { userId, taskId, planId, result } = params;
  await admin
    .from("task_steps")
    .update({ status: "in_progress" })
    .eq("plan_id", planId)
    .eq("user_id", userId)
    .eq("kind", "collect_quotes")
    .eq("status", "pending");
  await transitionPath({
    taskId,
    userId,
    from: "APPROVED",
    path: ["EXECUTING", "WAITING_FOR_PROVIDER"],
    actor: "system",
    type: "quote_requests_sent",
    data: { inbox: result.inbox.length, assisted: result.assisted.length, skipped: result.skipped.length },
  });
  const parts: string[] = [];
  if (result.inbox.length) parts.push(`Sent to ${names(result.inbox)} in their SwaDe inbox.`);
  if (result.assisted.length) {
    parts.push(
      `A SwaDe team member will contact ${names(result.assisted)} and record ${result.assisted.length === 1 ? "their" : "each"} reply.`,
    );
  }
  if (result.skipped.length) parts.push(`Not sent to ${names(result.skipped)}: no longer listed with SwaDe.`);
  parts.push(
    `Providers have ${REQUEST_TTL_HOURS} hours to reply. Your name, phone number and map location were not shared. Nothing is booked.`,
  );
  await admin.from("task_messages").insert({
    task_id: taskId,
    user_id: userId,
    role: "system",
    content: parts.join(" "),
    metadata: { kind: "quote_requests_sent" },
  });
}
