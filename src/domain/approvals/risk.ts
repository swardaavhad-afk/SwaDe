/**
 * Central action-risk classification (spec § 21).
 *
 * Every tool in the future tool registry declares one ActionKind. The
 * execution layer looks up its risk here — the AI never decides risk itself.
 */
export const ACTION_KINDS = [
  // Low risk
  "search",
  "compare",
  "prepare_quotation_request",
  "generate_draft",
  "organize_information",
  // Medium risk
  "contact_provider",
  "share_task_details",
  "send_quotation_request",
  // High risk
  "initiate_payment",
  "confirm_paid_booking",
  "purchase_commitment",
  "contractual_commitment",
  "cancel_booking",
  "modify_booking",
  "share_sensitive_information",
  "official_submission",
] as const;

export type ActionKind = (typeof ACTION_KINDS)[number];
export type RiskLevel = "low" | "medium" | "high";

const RISK: Record<ActionKind, RiskLevel> = {
  search: "low",
  compare: "low",
  prepare_quotation_request: "low",
  generate_draft: "low",
  organize_information: "low",
  contact_provider: "medium",
  share_task_details: "medium",
  send_quotation_request: "medium",
  initiate_payment: "high",
  confirm_paid_booking: "high",
  purchase_commitment: "high",
  contractual_commitment: "high",
  cancel_booking: "high",
  modify_booking: "high",
  share_sensitive_information: "high",
  official_submission: "high",
};

export function riskOf(action: ActionKind): RiskLevel {
  return RISK[action];
}

export interface ConsentSettings {
  /**
   * The user has opted in to let SwaDe perform medium-risk actions (e.g. send a
   * quotation request with selected details) without asking each time.
   * High-risk actions always ask, regardless of settings.
   */
  allowMediumRiskWithoutPrompt: boolean;
}

export const DEFAULT_CONSENT: ConsentSettings = { allowMediumRiskWithoutPrompt: false };

export function requiresApproval(action: ActionKind, consent: ConsentSettings = DEFAULT_CONSENT): boolean {
  const risk = riskOf(action);
  if (risk === "high") return true;
  if (risk === "medium") return !consent.allowMediumRiskWithoutPrompt;
  return false;
}

export type ApprovalStatus = "pending" | "approved" | "declined" | "expired" | "revoked" | "consumed";

export interface ApprovalRecord {
  id: string;
  userId: string;
  taskId: string;
  action: ActionKind;
  /** Amount the user approved, in minor units (paise). null when no cost is involved. */
  approvedAmountMinor: number | null;
  currency: "INR";
  status: ApprovalStatus;
  expiresAt: Date;
}

export interface ProposedAction {
  userId: string;
  taskId: string;
  action: ActionKind;
  amountMinor: number | null;
}

export type ApprovalCheck =
  | { ok: true }
  | { ok: false; reason: "NOT_FOUND" | "WRONG_SCOPE" | "NOT_APPROVED" | "EXPIRED" | "AMOUNT_EXCEEDED" };

/**
 * Check that an approval record actually covers the action about to run.
 * An approval for one task/action/amount can never be reused for another.
 */
export function approvalCovers(
  approval: ApprovalRecord | null | undefined,
  proposed: ProposedAction,
  now: Date = new Date(),
): ApprovalCheck {
  if (!approval) return { ok: false, reason: "NOT_FOUND" };
  if (
    approval.userId !== proposed.userId ||
    approval.taskId !== proposed.taskId ||
    approval.action !== proposed.action
  ) {
    return { ok: false, reason: "WRONG_SCOPE" };
  }
  if (approval.status !== "approved") return { ok: false, reason: "NOT_APPROVED" };
  if (approval.expiresAt.getTime() <= now.getTime()) return { ok: false, reason: "EXPIRED" };
  if (proposed.amountMinor !== null) {
    if (approval.approvedAmountMinor === null || proposed.amountMinor > approval.approvedAmountMinor) {
      return { ok: false, reason: "AMOUNT_EXCEEDED" };
    }
  }
  return { ok: true };
}
