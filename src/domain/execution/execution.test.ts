import { describe, expect, it } from "vitest";
import { type ApprovalRecord } from "@/domain/approvals/risk";
import { EMPTY_REQUIREMENTS } from "@/domain/ai/turn-schema";
import { CAPABILITIES, STEP_KINDS } from "@/domain/plans/capabilities";
import { approvalLifetimeMs, canMoveApproval, checkExecution, isDecidable, type ExecutionCheckInput } from "./guards";
import { isAutoRunnable, toolFor, TOOLS } from "./tools";

const now = new Date("2026-11-28T10:00:00Z");
const approval: ApprovalRecord = {
  id: "ap1",
  userId: "u1",
  taskId: "t1",
  action: "send_quotation_request",
  approvedAmountMinor: null,
  currency: "INR",
  status: "approved",
  expiresAt: new Date("2026-11-29T10:00:00Z"),
};
const base: ExecutionCheckInput = {
  planActive: true,
  taskState: "PLANNED",
  step: { status: "pending", availability: "available", requiresApproval: false, actionKind: "prepare_quotation_request", dependsOn: [1] },
  completedPositions: new Set([1]),
  toolImplemented: true,
  approval: null,
  proposed: { userId: "u1", taskId: "t1", amountMinor: null },
  recentRuns: 0,
  maxRunsPerHour: 60,
  now,
};

describe("checkExecution", () => {
  it("allows an available, implemented, unblocked step", () => {
    expect(checkExecution(base)).toEqual({ ok: true });
  });

  it.each([
    [{ planActive: false }, "PLAN_SUPERSEDED"],
    [{ taskState: "CANCELLED" as const }, "TASK_CLOSED"],
    [{ taskState: "NEEDS_INFORMATION" as const }, "TASK_NOT_READY"],
    [{ taskState: "AWAITING_APPROVAL" as const }, "TASK_NOT_READY"],
    [{ step: { ...base.step, status: "done" } }, "STEP_NOT_PENDING"],
    [{ completedPositions: new Set<number>() }, "DEPENDENCIES_NOT_DONE"],
    [{ step: { ...base.step, availability: "coming_soon" as const } }, "CAPABILITY_UNAVAILABLE"],
    [{ toolImplemented: false }, "TOOL_NOT_IMPLEMENTED"],
    [{ recentRuns: 60 }, "RATE_LIMITED"],
  ])("refuses %o → %s", (over, reason) => {
    expect(checkExecution({ ...base, ...over } as ExecutionCheckInput)).toEqual({ ok: false, reason });
  });

  describe("approval-gated steps", () => {
    const gated: ExecutionCheckInput = {
      ...base,
      step: { ...base.step, requiresApproval: true, actionKind: "send_quotation_request" },
    };

    it("refuses without an approval", () => {
      expect(checkExecution(gated)).toEqual({ ok: false, reason: "APPROVAL_REQUIRED" });
    });

    it("runs with a matching, unexpired, unused approval", () => {
      expect(checkExecution({ ...gated, approval })).toEqual({ ok: true });
    });

    it.each([
      [{ status: "pending" as const }],
      [{ status: "consumed" as const }],
      [{ status: "declined" as const }],
      [{ expiresAt: now }],
      [{ taskId: "other" }],
      [{ action: "confirm_paid_booking" as const }],
    ])("refuses an approval that doesn't cover the action: %o", (over) => {
      expect(checkExecution({ ...gated, approval: { ...approval, ...over } })).toEqual({ ok: false, reason: "APPROVAL_INVALID" });
    });

    it("refuses when the cost is higher than approved", () => {
      const paid = { ...gated, step: { ...gated.step, actionKind: "confirm_paid_booking" as const }, proposed: { ...gated.proposed, amountMinor: 200_000 } };
      expect(checkExecution({ ...paid, approval: { ...approval, action: "confirm_paid_booking", approvedAmountMinor: 150_000 } })).toEqual({
        ok: false,
        reason: "APPROVAL_INVALID",
      });
    });
  });
});

describe("approval lifecycle", () => {
  it("only moves forward and is used at most once", () => {
    expect(canMoveApproval("pending", "approved")).toBe(true);
    expect(canMoveApproval("approved", "consumed")).toBe(true);
    expect(canMoveApproval("consumed", "approved")).toBe(false);
    expect(canMoveApproval("declined", "approved")).toBe(false);
    expect(canMoveApproval("expired", "approved")).toBe(false);
    expect(canMoveApproval("pending", "consumed")).toBe(false);
  });

  it("can only be decided while pending and unexpired", () => {
    expect(isDecidable({ status: "pending", expiresAt: new Date(now.getTime() + 1000) }, now)).toBe(true);
    expect(isDecidable({ status: "pending", expiresAt: now }, now)).toBe(false);
    expect(isDecidable({ status: "approved", expiresAt: new Date(now.getTime() + 1000) }, now)).toBe(false);
  });

  it("riskier approvals expire sooner", () => {
    expect(approvalLifetimeMs("high")).toBeLessThan(approvalLifetimeMs("medium"));
  });
});

describe("tool registry", () => {
  it("has exactly one tool per step kind, except approval steps", () => {
    for (const kind of STEP_KINDS) {
      const matches = TOOLS.filter((t) => t.stepKind === kind);
      expect(matches.length, kind).toBe(kind === "approve" ? 0 : 1);
    }
  });

  it("a capability is 'available' exactly when its tool is implemented", () => {
    for (const kind of STEP_KINDS) {
      if (kind === "approve") continue;
      expect(CAPABILITIES[kind].availability === "available", kind).toBe(toolFor(kind)!.implemented);
    }
  });

  it("implemented tools have a run function; external tools are not implemented yet", () => {
    for (const t of TOOLS) {
      if (t.implemented) expect(typeof t.run).toBe("function");
      if (t.scope === "external") expect(t.implemented).toBe(false);
    }
  });

  it("auto-runs only internal, implemented steps that need no approval", () => {
    expect(isAutoRunnable("prepare_brief", false)).toBe(true);
    expect(isAutoRunnable("prepare_brief", true)).toBe(false);
    expect(isAutoRunnable("send_requests", false)).toBe(false);
    expect(isAutoRunnable("approve", true)).toBe(false);
  });

  it("the brief tool produces the brief from the user's details", () => {
    const out = toolFor("prepare_brief")!.run!({ category: "painting", requirements: { ...EMPTY_REQUIREMENTS, scope: "2BHK walls" } });
    expect(String(out.brief)).toContain("Work needed: 2BHK walls");
  });
});
