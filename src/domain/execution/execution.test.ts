import { describe, expect, it } from "vitest";
import { requiresApproval, type ApprovalRecord } from "@/domain/approvals/risk";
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
    // Resolved outside the engine: approvals by the user's decision, collecting quotes by providers' replies.
    const RESOLVED_BY_PEOPLE = new Set(["approve", "collect_quotes", "track", "confirm_completion"]);
    for (const kind of STEP_KINDS) {
      if (RESOLVED_BY_PEOPLE.has(kind)) continue;
      expect(CAPABILITIES[kind].availability === "available", kind).toBe(toolFor(kind)!.implemented);
    }
  });

  it("implemented tools have a run function; implemented external tools always need the user's approval", () => {
    for (const t of TOOLS) {
      if (t.implemented) expect(typeof t.run).toBe("function");
      if (t.scope === "external" && t.implemented) {
        expect(["send_quotation_requests", "book_provider"]).toContain(t.id);
        expect(t.action).not.toBeNull();
        expect(requiresApproval(t.action!)).toBe(true);
        expect(isAutoRunnable(t.stepKind, false)).toBe(false);
      }
    }
  });

  it("booking uses exactly the approved quote and keeps contact details out of the step result", () => {
    const run = toolFor("book")!.run!;
    const ctx = { category: "plumbing", requirements: EMPTY_REQUIREMENTS };
    expect(() => run({ ...ctx, approvalDetails: null })).toThrow();
    expect(() => run({ ...ctx, approvalDetails: { quotation_id: "q1", provider: { id: "p1", name: "A" } } })).toThrow();
    const out = run({
      ...ctx,
      approvalDetails: { quotation_id: "q1", provider: { id: "p1", name: "A" }, share: { name: "N", phone: "+919876543210", address: "12 Lane" } },
    });
    expect(out).toEqual({ quotationId: "q1", provider: { id: "p1", name: "A" } });
    expect(JSON.stringify(out)).not.toContain("9876543210");
  });

  it("dispatch uses exactly the approved providers and brief, and refuses without them", () => {
    const run = toolFor("send_requests")!.run!;
    const ctx = { category: "plumbing", requirements: EMPTY_REQUIREMENTS };
    expect(() => run({ ...ctx, approvalDetails: null })).toThrow();
    const out = run({ ...ctx, approvalDetails: { providers: [{ id: "p1", name: "A" }], brief: "Quotation request: Plumbing" } });
    expect(out).toEqual({ providers: [{ id: "p1", name: "A" }], brief: "Quotation request: Plumbing" });
  });

  it("auto-runs only internal, implemented steps that need no approval", () => {
    expect(isAutoRunnable("prepare_brief", false)).toBe(true);
    expect(isAutoRunnable("prepare_brief", true)).toBe(false);
    expect(isAutoRunnable("send_requests", false)).toBe(false);
    expect(isAutoRunnable("approve", true)).toBe(false);
  });

  it("the brief tool produces the brief from the user's details", () => {
    const out = toolFor("prepare_brief")!.run!({
      category: "painting",
      categoryLabel: "Painting",
      detailLines: ["Where: Interior"],
      requirements: { ...EMPTY_REQUIREMENTS, scope: "2BHK walls" },
    });
    expect(String(out.brief)).toContain("Quotation request: Painting");
    expect(String(out.brief)).toContain("Work needed: 2BHK walls");
    expect(String(out.brief)).toContain("Where: Interior");
  });
});

describe("directory tools (Phase 7)", () => {
  const amrutdham = { slug: "nashik-amrutdham", locality: "Amrutdham", city: "Nashik" };
  const listed = {
    id: "p1",
    businessName: "Provider One",
    description: "Leak repairs and fittings",
    source: "operator_onboarding",
    verificationStatus: "unverified",
    listedAt: "2026-11-28T10:00:00Z",
    serviceDetails: null,
    areas: [amrutdham],
  };
  const ctx = (location: string, directory = [listed], active = true) => ({
    category: "plumbing",
    categoryLabel: "Plumbing",
    categoryActive: active,
    requirements: { ...EMPTY_REQUIREMENTS, location },
    directory,
    areas: [amrutdham],
  });

  it("finds listed providers serving the location", () => {
    const out = toolFor("find_providers")!.run!(ctx("Amrutdham, Nashik"));
    expect((out.matches as unknown[]).length).toBe(1);
    expect(String(out.note)).toContain("Found 1 provider");
  });

  it("says honestly when none are listed in a covered area", () => {
    const out = toolFor("find_providers")!.run!(ctx("Amrutdham, Nashik", []));
    expect(out.matches).toEqual([]);
    expect(String(out.note)).toContain("No providers are listed with SwaDe for Plumbing");
  });

  it("says when SwaDe isn't listing providers for a category yet", () => {
    const out = toolFor("find_providers")!.run!(ctx("Amrutdham", [], false));
    expect(out.gap).toBe("not_offered");
    expect(String(out.note)).toContain("isn't listing providers for Plumbing yet");
  });

  it("asks the user to choose a service when the category is unknown", () => {
    const out = toolFor("find_providers")!.run!({ ...ctx("Amrutdham"), category: null });
    expect(out.gap).toBe("no_category");
  });

  it("asks for a better location when the place couldn't be put on the map", () => {
    const out = toolFor("find_providers")!.run!(ctx("Kothrud, Pune", []));
    expect(out.gap).toBe("location_unplaced");
    expect(String(out.note)).toContain(`couldn't find "Kothrud, Pune" on the map`);
    expect(String(out.note)).not.toMatch(/pilot|doesn't cover/);
  });

  it("compares only what was found, with unknowns shown as unknown", () => {
    const found = toolFor("find_providers")!.run!(ctx("Amrutdham"));
    const out = toolFor("compare_options")!.run!({ ...ctx("Amrutdham"), previous: { find_providers: found } });
    const [row] = out.rows as { ratings: string; price: string; verification: string }[];
    expect(row).toMatchObject({ ratings: "No ratings yet", price: "Not stated: ask for a quote", verification: "Not verified yet" });
    expect(toolFor("compare_options")!.run!({ ...ctx("Amrutdham"), previous: {} }).rows).toEqual([]);
  });
});

describe("proximity search mode", () => {
  const base = {
    id: "n1",
    businessName: "Nearby One",
    description: null,
    source: "operator_onboarding",
    verificationStatus: "unverified",
    listedAt: "2026-11-01T00:00:00Z",
    serviceDetails: null,
    subcategories: [],
    languages: [],
    yearsInBusiness: null,
    workingHours: null,
    distanceKm: 2,
    approxLat: 20.02,
    approxLng: 73.82,
    availability: "service_area" as const,
    availableUntil: null,
    availabilityConfirmedAt: null,
    availabilityConfirmedBy: null,
    matchType: "distance" as const,
    areaLabel: null,
  };
  const ctx = (nearby: (typeof base)[], max?: number) => ({
    category: "electrical",
    categoryLabel: "Electrical",
    categoryActive: true,
    requirements: { ...EMPTY_REQUIREMENTS, location: "Current location" },
    point: { lat: 20.024, lng: 73.821 },
    nearby,
    maxRadiusKm: max,
  });

  it("finds nearby providers and reports the radius used", () => {
    const out = toolFor("find_providers")!.run!(ctx([base]));
    expect(out.mode).toBe("nearby");
    expect(String(out.note)).toContain("Found 1 Electrical provider within 25 km");
  });

  it("offers a wider search when none are nearby, then stops offering at 50 km", () => {
    const out = toolFor("find_providers")!.run!(ctx([]));
    expect(out.gap).toBe("none_nearby");
    expect(out.canWiden).toBe(true);
    expect(String(out.note)).toContain("search wider");
    const wide = toolFor("find_providers")!.run!(ctx([], 50));
    expect(wide.canWiden).toBe(false);
  });

  it("comparison shows approximate distance and honest availability", () => {
    const found = toolFor("find_providers")!.run!(ctx([base]));
    const out = toolFor("compare_options")!.run!({ ...ctx([base]), previous: { find_providers: found } });
    const [row] = out.rows as { serves: string; availability: string; ratings: string }[];
    expect(row).toMatchObject({ serves: "About 2.0 km away", availability: "Serves this area: availability not confirmed", ratings: "No ratings yet" });
  });
});
