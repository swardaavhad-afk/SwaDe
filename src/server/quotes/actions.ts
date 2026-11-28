"use server";

import { refresh, revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrors } from "@/domain/auth/schemas";
import { declineSchema, quoteInputSchema, shortlistSchema, staffQuoteSchema } from "@/domain/quotes/quotes";
import { requireOnboardedUser, requireStaff } from "@/server/auth/dal";
import { ownsRequest } from "./inbox";
import { markContacted } from "./ops";
import { recordResponse } from "./respond";
import { startAnotherRound } from "./rounds";
import { requestQuotesApproval } from "./shortlist";

export type QuoteFormState =
  | { status: "idle" }
  | { status: "error"; message?: string; fields?: Record<string, string>; values?: Record<string, string> }
  | { status: "done"; message?: string };

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};
const uuid = z.uuid();

function quoteRaw(fd: FormData) {
  return {
    priceType: str(fd, "priceType"),
    amount: str(fd, "amount"),
    visitCharge: str(fd, "visitCharge"),
    scope: str(fd, "scope"),
    materials: str(fd, "materials"),
    timing: str(fd, "timing"),
    exclusions: str(fd, "exclusions"),
    warranty: str(fd, "warranty"),
    validDays: str(fd, "validDays"),
    notes: str(fd, "notes"),
  };
}

/** Customer: ask for approval to send the brief to the providers they picked. */
export async function shortlistAction(_prev: QuoteFormState, fd: FormData): Promise<QuoteFormState> {
  const { user } = await requireOnboardedUser("/app");
  const taskId = str(fd, "taskId");
  if (!uuid.safeParse(taskId).success) return { status: "error", message: "We couldn't find that task." };
  const parsed = shortlistSchema.safeParse({
    providerIds: fd.getAll("providerIds").filter((v): v is string => typeof v === "string"),
    includeBudget: str(fd, "includeBudget") || undefined,
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Pick providers to ask." };
  const r = await requestQuotesApproval(user.id, taskId, parsed.data);
  revalidatePath("/app", "layout");
  refresh();
  return r.ok ? { status: "done" } : { status: "error", message: r.message };
}

/** Customer: after a round has finished, search again and pick more providers. */
export async function askMoreProvidersAction(_prev: QuoteFormState, fd: FormData): Promise<QuoteFormState> {
  const { user } = await requireOnboardedUser("/app");
  const taskId = str(fd, "taskId");
  if (!uuid.safeParse(taskId).success) return { status: "error", message: "We couldn't find that task." };
  const r = await startAnotherRound(user.id, taskId);
  revalidatePath("/app", "layout");
  refresh();
  return r.ok ? { status: "done" } : { status: "error", message: r.message };
}

/** Provider: answer a request in their inbox with a quote. */
export async function providerQuoteAction(_prev: QuoteFormState, fd: FormData): Promise<QuoteFormState> {
  const { user } = await requireOnboardedUser("/providers/inbox");
  const requestId = str(fd, "requestId");
  const raw = quoteRaw(fd);
  if (!uuid.safeParse(requestId).success || !(await ownsRequest(requestId))) return { status: "error", message: "Request not found." };
  const parsed = quoteInputSchema.safeParse(raw);
  if (!parsed.success) return { status: "error", fields: fieldErrors(parsed.error), values: raw };
  const r = await recordResponse(requestId, { kind: "provider", userId: user.id }, { kind: "quote", quote: parsed.data });
  revalidatePath("/providers/inbox");
  refresh();
  return r.ok
    ? { status: "done", message: "Quote sent. The customer can now compare it." }
    : { status: "error", message: r.message, values: raw };
}

/** Provider: decline a request. */
export async function providerDeclineAction(_prev: QuoteFormState, fd: FormData): Promise<QuoteFormState> {
  const { user } = await requireOnboardedUser("/providers/inbox");
  const requestId = str(fd, "requestId");
  if (!uuid.safeParse(requestId).success || !(await ownsRequest(requestId))) return { status: "error", message: "Request not found." };
  const parsed = declineSchema.safeParse({ reason: str(fd, "reason") });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };
  const r = await recordResponse(requestId, { kind: "provider", userId: user.id }, { kind: "decline", reason: parsed.data.reason });
  revalidatePath("/providers/inbox");
  refresh();
  return r.ok ? { status: "done", message: "Declined. The customer has been told." } : { status: "error", message: r.message };
}

/** Staff: record that they contacted the provider (assisted channel). */
export async function markContactedAction(_prev: QuoteFormState, fd: FormData): Promise<QuoteFormState> {
  const { user } = await requireStaff("/ops/dispatch");
  const requestId = str(fd, "requestId");
  const note = str(fd, "note").trim();
  if (!uuid.safeParse(requestId).success) return { status: "error", message: "Request not found." };
  if (note.length < 5 || note.length > 500) return { status: "error", message: "Say how you contacted them (5–500 characters)." };
  const r = await markContacted(user.id, requestId, note);
  revalidatePath("/ops", "layout");
  refresh();
  return r.ok ? { status: "done" } : { status: "error", message: r.message };
}

/** Staff: record the provider's quote, obtained by phone or in person. */
export async function staffQuoteAction(_prev: QuoteFormState, fd: FormData): Promise<QuoteFormState> {
  const { user } = await requireStaff("/ops/dispatch");
  const requestId = str(fd, "requestId");
  const raw = { ...quoteRaw(fd), sourceNote: str(fd, "sourceNote") };
  if (!uuid.safeParse(requestId).success) return { status: "error", message: "Request not found." };
  const parsed = staffQuoteSchema.safeParse(raw);
  if (!parsed.success) return { status: "error", fields: fieldErrors(parsed.error), values: raw };
  const { sourceNote, ...quote } = parsed.data;
  const r = await recordResponse(requestId, { kind: "staff", userId: user.id, sourceNote }, { kind: "quote", quote });
  revalidatePath("/ops", "layout");
  refresh();
  return r.ok ? { status: "done", message: "Quote recorded." } : { status: "error", message: r.message, values: raw };
}

/** Staff: record that the provider declined. */
export async function staffDeclineAction(_prev: QuoteFormState, fd: FormData): Promise<QuoteFormState> {
  const { user } = await requireStaff("/ops/dispatch");
  const requestId = str(fd, "requestId");
  const sourceNote = str(fd, "sourceNote").trim();
  if (!uuid.safeParse(requestId).success) return { status: "error", message: "Request not found." };
  if (sourceNote.length < 5) return { status: "error", message: "Say how you got this answer." };
  const parsed = declineSchema.safeParse({ reason: str(fd, "reason") });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };
  const r = await recordResponse(
    requestId,
    { kind: "staff", userId: user.id, sourceNote },
    { kind: "decline", reason: parsed.data.reason },
  );
  revalidatePath("/ops", "layout");
  refresh();
  return r.ok ? { status: "done", message: "Decline recorded." } : { status: "error", message: r.message };
}
