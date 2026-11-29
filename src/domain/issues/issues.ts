import { z } from "zod";

/**
 * Phase 10: issues (problems, disputes, escalation). Pure rules: who may
 * report what, severity and SLA, the status machine (mirrored by the database
 * guard in 20261129210000_issues.sql), honest wording and upload validation.
 *
 * SwaDe doesn't move money. Outcomes say what was agreed or decided; they
 * never promise refunds, compensation or penalties.
 */

export const ISSUE_CATEGORIES = [
  "work_not_done",
  "incomplete_work",
  "poor_quality",
  "provider_no_show",
  "customer_no_show",
  "delay",
  "cancellation",
  "pricing",
  "conduct",
  "safety",
  "other",
] as const;
export type IssueCategory = (typeof ISSUE_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<IssueCategory, string> = {
  work_not_done: "The work wasn't done",
  incomplete_work: "The work is incomplete",
  poor_quality: "Poor quality work",
  provider_no_show: "The provider didn't turn up",
  customer_no_show: "The customer wasn't there",
  delay: "Delay or lateness",
  cancellation: "A problem with a cancellation",
  pricing: "A disagreement about the price",
  conduct: "Unprofessional behaviour",
  safety: "A safety concern",
  other: "Something else",
};

export type ReporterRole = "customer" | "provider";

/** What each side can report. Without a booking, a customer can only raise general concerns. */
export function categoriesFor(role: ReporterRole, hasBooking: boolean): IssueCategory[] {
  if (role === "provider") return ["customer_no_show", "delay", "cancellation", "pricing", "conduct", "safety", "other"];
  if (!hasBooking) return ["conduct", "safety", "other"];
  return ["work_not_done", "incomplete_work", "poor_quality", "provider_no_show", "delay", "cancellation", "pricing", "conduct", "safety", "other"];
}

export type IssueSeverity = "low" | "normal" | "high" | "urgent";
export const SEVERITIES: readonly IssueSeverity[] = ["low", "normal", "high", "urgent"];

/** Initial severity from the category (staff can change it). Safety is always urgent. */
export function defaultSeverity(category: IssueCategory): IssueSeverity {
  if (category === "safety") return "urgent";
  if (["work_not_done", "provider_no_show", "customer_no_show", "conduct"].includes(category)) return "high";
  return "normal";
}

/** First-response targets for the SwaDe team, in hours. */
export const SLA_HOURS: Record<IssueSeverity, number> = { urgent: 2, high: 8, normal: 24, low: 72 };

export function slaDueAt(severity: IssueSeverity, from: Date = new Date()): string {
  return new Date(from.getTime() + SLA_HOURS[severity] * 3600_000).toISOString();
}

// ------------------------------------------------------------ status machine

export type IssueStatus = "open" | "under_review" | "awaiting_customer" | "awaiting_provider" | "escalated" | "resolved" | "closed";
const WORKING: IssueStatus[] = ["under_review", "awaiting_customer", "awaiting_provider"];

/** Keep identical to issues_guard() in the migration (parity test). */
export const ISSUE_TRANSITIONS: Readonly<Record<IssueStatus, readonly IssueStatus[]>> = {
  open: [...WORKING, "escalated", "resolved", "closed"],
  under_review: [...WORKING, "escalated", "resolved", "closed"],
  awaiting_customer: [...WORKING, "escalated", "resolved", "closed"],
  awaiting_provider: [...WORKING, "escalated", "resolved", "closed"],
  escalated: [...WORKING, "resolved"],
  resolved: ["closed", "under_review"],
  closed: [],
};

export function canMoveIssue(from: IssueStatus, to: IssueStatus): boolean {
  return from !== to && ISSUE_TRANSITIONS[from].includes(to);
}

export const isIssueOpen = (s: IssueStatus) => s !== "resolved" && s !== "closed";

/** What the parties see. */
export const STATUS_LABELS: Record<IssueStatus, string> = {
  open: "Reported, waiting for the SwaDe team",
  under_review: "The SwaDe team is reviewing it",
  awaiting_customer: "Waiting for the customer's reply",
  awaiting_provider: "Waiting for the provider's reply",
  escalated: "Escalated to a senior team member",
  resolved: "Resolved",
  closed: "Closed",
};

export type IssueOutcome =
  | "resolved_by_agreement"
  | "provider_to_return"
  | "no_fault_found"
  | "not_substantiated"
  | "customer_withdrew"
  | "referred_to_authorities"
  | "other";

/** Outcome wording. Never a refund, compensation or penalty: SwaDe doesn't handle money. */
export const OUTCOME_LABELS: Record<IssueOutcome, string> = {
  resolved_by_agreement: "Resolved by agreement between the customer and the provider",
  provider_to_return: "The provider agreed to return and complete or fix the work",
  no_fault_found: "Reviewed: no fault found on either side",
  not_substantiated: "Reviewed: the report couldn't be confirmed",
  customer_withdrew: "Withdrawn by the person who reported it",
  referred_to_authorities: "Referred to the appropriate authorities",
  other: "Other outcome (see the note)",
};

/** SLA: the team's first response is due by sla_due_at while the issue is open. */
export function isOverdue(i: { status: IssueStatus; firstResponseAt: string | null; slaDueAt: string }, now: Date = new Date()): boolean {
  return isIssueOpen(i.status) && !i.firstResponseAt && new Date(i.slaDueAt) <= now;
}

/** Customers may report a completed booking for this long after completion. */
export const REPORT_WINDOW_DAYS = 14;
export function reportWindowOpen(completedAt: string | null, now: Date = new Date()): boolean {
  return !completedAt || now.getTime() - new Date(completedAt).getTime() <= REPORT_WINDOW_DAYS * 86_400_000;
}

// ------------------------------------------------------------ limits

export const LIMITS = {
  reportsPerDay: 5,
  messagesPerHour: 30,
  filesPerSubmission: 3,
  filesPerIssuePerUser: 10,
  maxFileBytes: 3 * 1024 * 1024,
} as const;

// ------------------------------------------------------------ validation

const clean = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep this under ${max} characters.`)
    .transform((s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ""));

export const reportSchema = z.object({
  category: z.enum(ISSUE_CATEGORIES, { message: "Choose what went wrong." }),
  summary: clean(140).pipe(z.string().min(5, "Give it a short title (at least 5 characters).")),
  description: clean(2000).pipe(z.string().min(10, "Describe what happened (at least 10 characters).")),
  shareEvidence: z
    .string()
    .optional()
    .transform((v) => v !== "no"),
});
export type ReportInput = z.output<typeof reportSchema>;

export const messageSchema = z.object({ body: clean(2000).pipe(z.string().min(1, "Write a message.")) });

export const staffStatusSchema = z.object({ status: z.enum(["under_review", "awaiting_customer", "awaiting_provider"]) });
export const severitySchema = z.object({ severity: z.enum(["low", "normal", "high", "urgent"]) });
export const escalateSchema = z.object({ note: clean(500).pipe(z.string().min(10, "Say why it's escalated (at least 10 characters).")) });
export const resolveSchema = z.object({
  outcome: z.enum(
    ["resolved_by_agreement", "provider_to_return", "no_fault_found", "not_substantiated", "customer_withdrew", "referred_to_authorities", "other"],
    { message: "Choose the outcome." },
  ),
  note: clean(1000).pipe(z.string().min(10, "Explain the resolution to both parties (at least 10 characters).")),
});
export const withdrawSchema = z.object({ note: clean(1000).optional() });

// ------------------------------------------------------------ uploads

export type EvidenceType = "image/jpeg" | "image/png" | "image/webp";
export const EXTENSION: Record<EvidenceType, "jpg" | "png" | "webp"> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** The real file type from its first bytes (the browser-declared type and the file name are not trusted). */
export function sniffImage(bytes: Uint8Array): EvidenceType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)) return "image/png";
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

/** Check one upload: size and real type. Returns the type, or an error message. */
export function checkUpload(bytes: Uint8Array): { ok: true; type: EvidenceType } | { ok: false; message: string } {
  if (bytes.length === 0) return { ok: false, message: "That file is empty." };
  if (bytes.length > LIMITS.maxFileBytes) return { ok: false, message: "Each photo must be 3 MB or smaller." };
  const type = sniffImage(bytes);
  if (!type) return { ok: false, message: "Only photos (JPEG, PNG or WebP) can be attached." };
  return { ok: true, type };
}
