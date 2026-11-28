import { describe, expect, it } from "vitest";
import { ACTION_KINDS, approvalCovers, requiresApproval, riskOf, type ApprovalRecord } from "./risk";

const now = new Date("2026-11-28T10:00:00Z");
const base: ApprovalRecord = {
  id: "ap1",
  userId: "u1",
  taskId: "t1",
  action: "confirm_paid_booking",
  approvedAmountMinor: 150_000,
  currency: "INR",
  status: "approved",
  expiresAt: new Date("2026-11-28T11:00:00Z"),
};
const proposed = { userId: "u1", taskId: "t1", action: "confirm_paid_booking" as const, amountMinor: 150_000 };

describe("risk classification", () => {
  it("classifies every action kind", () => {
    for (const a of ACTION_KINDS) expect(["low", "medium", "high"]).toContain(riskOf(a));
  });

  it("high-risk actions always need approval, even with permissive consent", () => {
    for (const a of ACTION_KINDS.filter((k) => riskOf(k) === "high")) {
      expect(requiresApproval(a, { allowMediumRiskWithoutPrompt: true })).toBe(true);
    }
  });

  it("medium-risk actions need approval unless the user opted in", () => {
    expect(requiresApproval("send_quotation_request")).toBe(true);
    expect(requiresApproval("send_quotation_request", { allowMediumRiskWithoutPrompt: true })).toBe(false);
  });

  it("low-risk actions proceed without approval", () => {
    expect(requiresApproval("search")).toBe(false);
    expect(requiresApproval("compare")).toBe(false);
  });
});

describe("approvalCovers", () => {
  it("accepts a matching, unexpired approval", () => {
    expect(approvalCovers(base, proposed, now)).toEqual({ ok: true });
  });
  it("rejects missing approvals", () => {
    expect(approvalCovers(null, proposed, now)).toEqual({ ok: false, reason: "NOT_FOUND" });
  });
  it("rejects approvals for another task, user or action", () => {
    expect(approvalCovers({ ...base, taskId: "t2" }, proposed, now)).toMatchObject({ reason: "WRONG_SCOPE" });
    expect(approvalCovers({ ...base, userId: "u2" }, proposed, now)).toMatchObject({ reason: "WRONG_SCOPE" });
    expect(approvalCovers({ ...base, action: "initiate_payment" }, proposed, now)).toMatchObject({ reason: "WRONG_SCOPE" });
  });
  it("rejects pending, declined, consumed or expired approvals", () => {
    expect(approvalCovers({ ...base, status: "pending" }, proposed, now)).toMatchObject({ reason: "NOT_APPROVED" });
    expect(approvalCovers({ ...base, status: "consumed" }, proposed, now)).toMatchObject({ reason: "NOT_APPROVED" });
    expect(approvalCovers({ ...base, expiresAt: now }, proposed, now)).toMatchObject({ reason: "EXPIRED" });
  });
  it("rejects amounts above what was approved", () => {
    expect(approvalCovers(base, { ...proposed, amountMinor: 150_001 }, now)).toMatchObject({ reason: "AMOUNT_EXCEEDED" });
    expect(approvalCovers({ ...base, approvedAmountMinor: null }, proposed, now)).toMatchObject({
      reason: "AMOUNT_EXCEEDED",
    });
    expect(approvalCovers(base, { ...proposed, amountMinor: 100_000 }, now)).toEqual({ ok: true });
  });
});
