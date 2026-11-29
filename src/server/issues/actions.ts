"use server";

import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { fieldErrors } from "@/domain/auth/schemas";
import { escalateSchema, messageSchema, reportSchema, resolveSchema, severitySchema, staffStatusSchema, withdrawSchema } from "@/domain/issues/issues";
import { requireOnboardedUser, requireStaff } from "@/server/auth/dal";
import { addInternalNote, assignIssue, closeIssue, escalateIssue, messageParties, resolveIssue, setIssueSeverity, setIssueStatus, type OpsResult } from "./ops";
import { addPartyMessage, reportIssue, withdrawIssue } from "./service";

export type IssueFormState =
  | { status: "idle" }
  | { status: "error"; message?: string; fields?: Record<string, string>; values?: Record<string, string> }
  | { status: "done"; message?: string };

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};
const filesOf = (fd: FormData) => fd.getAll("evidence").filter((v): v is File => typeof v === "object" && v !== null && "arrayBuffer" in v && (v as File).size > 0);
const uuid = z.uuid();

function revalidate() {
  revalidatePath("/app", "layout");
  revalidatePath("/ops", "layout");
  revalidatePath("/providers/inbox");
  refresh();
}

// ------------------------------------------------------------ customer / provider

/** Report a problem. `as=customer` with a task (and optional booking); `as=provider` with a booking. */
export async function reportIssueAction(_prev: IssueFormState, fd: FormData): Promise<IssueFormState> {
  const { user } = await requireOnboardedUser("/app");
  const as = str(fd, "as") === "provider" ? "provider" : "customer";
  const taskId = str(fd, "taskId") || null;
  const bookingId = str(fd, "bookingId") || null;
  if ((taskId && !uuid.safeParse(taskId).success) || (bookingId && !uuid.safeParse(bookingId).success)) {
    return { status: "error", message: "We couldn't find that task or booking." };
  }
  const raw = { category: str(fd, "category"), summary: str(fd, "summary"), description: str(fd, "description"), shareEvidence: str(fd, "shareEvidence") };
  const parsed = reportSchema.safeParse({ ...raw, shareEvidence: raw.shareEvidence || undefined });
  if (!parsed.success) return { status: "error", fields: fieldErrors(parsed.error), values: raw };
  const r = await reportIssue({ userId: user.id, role: as, taskId, bookingId, input: parsed.data, files: filesOf(fd) });
  if (!r.ok) return { status: "error", message: r.message, values: raw };
  revalidate();
  redirect(`/app/issues/${r.issueId}`);
}

export async function partyMessageAction(_prev: IssueFormState, fd: FormData): Promise<IssueFormState> {
  const { user } = await requireOnboardedUser("/app");
  const issueId = str(fd, "issueId");
  if (!uuid.safeParse(issueId).success) return { status: "error", message: "Issue not found." };
  const files = filesOf(fd);
  const parsed = messageSchema.safeParse({ body: str(fd, "body") });
  if (!parsed.success && files.length === 0) return { status: "error", message: parsed.error.issues[0]?.message ?? "Write a message." };
  const r = await addPartyMessage(issueId, user.id, parsed.success ? parsed.data.body : "", files, str(fd, "shareEvidence") !== "no");
  revalidate();
  return r.ok ? { status: "done", message: "Sent." } : { status: "error", message: r.message };
}

export async function withdrawIssueAction(_prev: IssueFormState, fd: FormData): Promise<IssueFormState> {
  const { user } = await requireOnboardedUser("/app");
  const issueId = str(fd, "issueId");
  if (!uuid.safeParse(issueId).success) return { status: "error", message: "Issue not found." };
  if (str(fd, "confirm") !== "yes") return { status: "error", message: "Tick the box to confirm." };
  const parsed = withdrawSchema.safeParse({ note: str(fd, "note") || undefined });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };
  const r = await withdrawIssue(issueId, user.id, parsed.data.note ?? null);
  revalidate();
  return r.ok ? { status: "done", message: "Withdrawn." } : { status: "error", message: r.message };
}

// ------------------------------------------------------------ SwaDe team

/** Every team action on an issue. Role-gated (requireStaff); each action is audited by the service. */
export async function staffIssueAction(_prev: IssueFormState, fd: FormData): Promise<IssueFormState> {
  const { user, role } = await requireStaff("/ops/issues");
  const staff = { userId: user.id, role };
  const issueId = str(fd, "issueId");
  if (!uuid.safeParse(issueId).success) return { status: "error", message: "Issue not found." };
  const op = str(fd, "op");
  let r: OpsResult;
  switch (op) {
    case "assign_me":
      r = await assignIssue(staff, issueId, user.id);
      break;
    case "assign": {
      const to = str(fd, "assigneeId");
      if (to && !uuid.safeParse(to).success) return { status: "error", message: "Choose a team member." };
      r = await assignIssue(staff, issueId, to || null);
      break;
    }
    case "severity": {
      const p = severitySchema.safeParse({ severity: str(fd, "severity") });
      if (!p.success) return { status: "error", message: "Choose a severity." };
      r = await setIssueSeverity(staff, issueId, p.data.severity);
      break;
    }
    case "status": {
      const p = staffStatusSchema.safeParse({ status: str(fd, "status") });
      if (!p.success) return { status: "error", message: "Choose a status." };
      r = await setIssueStatus(staff, issueId, p.data.status);
      break;
    }
    case "escalate": {
      const p = escalateSchema.safeParse({ note: str(fd, "note") });
      if (!p.success) return { status: "error", fields: fieldErrors(p.error) };
      r = await escalateIssue(staff, issueId, p.data.note);
      break;
    }
    case "message":
    case "note": {
      const files = filesOf(fd);
      const p = messageSchema.safeParse({ body: str(fd, "body") });
      if (!p.success && files.length === 0) return { status: "error", message: p.error.issues[0]?.message ?? "Write something." };
      const body = p.success ? p.data.body : "";
      r = op === "message" ? await messageParties(staff, issueId, body, files) : await addInternalNote(staff, issueId, body, files);
      break;
    }
    case "resolve": {
      const p = resolveSchema.safeParse({ outcome: str(fd, "outcome"), note: str(fd, "note") });
      if (!p.success) return { status: "error", fields: fieldErrors(p.error), values: { outcome: str(fd, "outcome"), note: str(fd, "note") } };
      r = await resolveIssue(staff, issueId, p.data.outcome, p.data.note);
      break;
    }
    case "close":
      r = await closeIssue(staff, issueId);
      break;
    default:
      return { status: "error", message: "Unknown action." };
  }
  revalidate();
  return r.ok ? { status: "done", message: "Saved." } : { status: "error", message: r.message };
}
