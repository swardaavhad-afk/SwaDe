import { describe, expect, it } from "vitest";
import { riskOf } from "@/domain/approvals/risk";
import { EMPTY_REQUIREMENTS } from "@/domain/ai/turn-schema";
import { missingFields } from "@/domain/ai/turn-outcome";
import { INTENTS } from "@/domain/intents/catalog";
import { quickRead } from "@/domain/intents/quick-classifier";
import { buildQuotationBrief } from "./brief";
import { availabilityFor, CAPABILITIES, STEP_KINDS } from "./capabilities";
import { applyRequirementsInput, requirementsInputSchema, seedRequirementsFromQuickRead } from "./requirements-input";
import { buildPlan, isPlannable } from "./templates";
import { isAutoRunnable } from "@/domain/execution/tools";

const req = {
  ...EMPTY_REQUIREMENTS,
  location: "Kothrud, Pune",
  timing: "next week",
  scope: "2BHK walls only, about 1100 sq ft",
  budget_inr: 40000,
  pickup_address: "Service centre, FC Road",
  drop_address: "Office, Baner",
};

describe("plan templates", () => {
  const plannable = INTENTS.filter((i) => isPlannable(i));

  it("covers the core workflows only", () => {
    expect(plannable.sort()).toEqual(["arrange_task", "find_and_book", "get_quotations", "plan_event"]);
    expect(buildPlan("general_research")).toBeNull();
  });

  for (const intent of ["find_and_book", "get_quotations", "arrange_task", "plan_event"] as const) {
    describe(intent, () => {
      const plan = buildPlan(intent)!;

      it("has sequential positions and valid dependencies", () => {
        plan.steps.forEach((s, i) => {
          expect(s.position).toBe(i + 1);
          for (const d of s.dependsOn) expect(d).toBeLessThan(s.position);
        });
      });

      it("takes mode and availability from the capability registry only", () => {
        const kinds = plan.steps.map((s) => s.kind);
        for (const s of plan.steps) {
          expect(s.availability).toBe(availabilityFor(s.kind, kinds));
          expect(s.executionMode).toBe(CAPABILITIES[s.kind].mode);
        }
      });

      it("requires approval for every consequential step", () => {
        for (const s of plan.steps) {
          if (s.risk === "high") expect(s.requiresApproval).toBe(true);
          if (s.kind === "approve") expect(s.requiresApproval).toBe(true);
          if (s.actionKind) expect(s.risk).toBe(riskOf(s.actionKind as never));
        }
        expect(plan.steps.some((s) => s.kind === "approve")).toBe(true);
      });

      it("approval comes before any booking, sending or arranging", () => {
        const firstApproval = plan.steps.find((s) => s.kind === "approve")!.position;
        for (const s of plan.steps.filter((x) => ["book", "send_requests", "arrange"].includes(x.kind))) {
          expect(s.position).toBeGreaterThan(firstApproval);
        }
      });

      it("starts with confirming requirements, and every step starts pending (the executor runs them)", () => {
        expect(plan.steps[0]!.kind).toBe("confirm_requirements");
        expect(plan.steps.every((s) => s.status === "pending" && s.result === null)).toBe(true);
      });
    });
  }

  it("tracking and completion are only offered in plans that can book", () => {
    const step = (intent: Parameters<typeof buildPlan>[0], kind: string) => buildPlan(intent)!.steps.find((s) => s.kind === kind)!;
    expect(step("find_and_book", "track").availability).toBe("available");
    expect(step("find_and_book", "confirm_completion").availability).toBe("available");
    for (const intent of ["get_quotations", "arrange_task", "plan_event"] as const) {
      expect(step(intent, "track").availability, intent).toBe("coming_soon");
    }
    expect(step("get_quotations", "confirm_completion").availability).toBe("coming_soon");
  });

  it("search, quotes and booking (Phase 9) are available; errands, payments and feedback are not yet", () => {
    for (const kind of ["find_providers", "compare_options", "send_requests", "collect_quotes", "book", "track", "confirm_completion"] as const) {
      expect(CAPABILITIES[kind].availability, kind).toBe("available");
    }
    for (const kind of ["arrange", "feedback"] as const) {
      expect(CAPABILITIES[kind].availability, kind).not.toBe("available");
    }
    expect(STEP_KINDS.every((k) => CAPABILITIES[k])).toBe(true);
  });
});

describe("quotation brief", () => {
  it("contains only the user's details plus standard questions", () => {
    const brief = buildQuotationBrief("Painting", req, ["Where: Interior", "Approximate area (sq ft): 1100"]);
    expect(brief).toContain("Quotation request: Painting");
    expect(brief).toContain("Location: Kothrud, Pune");
    expect(brief).toContain("Work needed: 2BHK walls only, about 1100 sq ft");
    expect(brief).toContain("Budget: up to ₹40,000");
    expect(brief).toContain("Where: Interior");
    expect(brief).toContain("Approximate area (sq ft): 1100");
    expect(buildQuotationBrief("Painting", req, [], { includeBudget: false })).not.toContain("Budget");
    expect(brief).toContain("Warranty");
    expect(brief).not.toMatch(/provider name|rating|₹\d+ (per|for)/i);
  });

  it("the quotations plan has an auto-runnable brief step", () => {
    const step = buildPlan("get_quotations")!.steps.find((s) => s.kind === "prepare_brief")!;
    expect(isAutoRunnable(step.kind, step.requiresApproval)).toBe(true);
  });
});

describe("requirements form", () => {
  it("validates and normalises input", () => {
    const r = requirementsInputSchema.parse({ location: "  Kothrud,   Pune ", budget_inr: "₹40,000", scope: "" });
    expect(r.location).toBe("Kothrud, Pune");
    expect(r.budget_inr).toBe(40000);
    expect(r.scope).toBeNull();
  });

  it("rejects bad values with helpful messages", () => {
    const r = requirementsInputSchema.safeParse({ budget_inr: "abc", location: "x" });
    expect(r.success).toBe(false);
    if (!r.success) {
      const msgs = r.error.issues.map((i) => i.message);
      expect(msgs).toContain("Enter a budget in rupees, like 5000.");
      expect(msgs).toContain("Add your area and city.");
    }
  });

  it("submitted fields replace known values; others are kept", () => {
    const known = { ...EMPTY_REQUIREMENTS, location: "Pune", timing: "tomorrow" };
    const input = requirementsInputSchema.parse({ location: "Baner, Pune", scope: "Fix kitchen tap" });
    const merged = applyRequirementsInput(known, input, new Set(["location", "scope"]));
    expect(merged).toMatchObject({ location: "Baner, Pune", timing: "tomorrow", scope: "Fix kitchen tap" });
    expect(missingFields("find_and_book", merged)).toEqual([]);
  });

  it("an emptied field clears the old value", () => {
    const known = { ...EMPTY_REQUIREMENTS, location: "Pune" };
    const merged = applyRequirementsInput(known, requirementsInputSchema.parse({ location: "" }), new Set(["location"]));
    expect(merged.location).toBeNull();
  });

  it("seeds from the quick read without treating 'near me' as a location", () => {
    expect(seedRequirementsFromQuickRead(quickRead("Find a plumber near me tomorrow under 1500 rupees"))).toMatchObject({
      location: null,
      timing: "tomorrow",
      budget_inr: 1500,
    });
    expect(seedRequirementsFromQuickRead(quickRead("Find a plumber in Pune")).location).toBe("Pune");
  });
});
