import { describe, expect, it } from "vitest";
import { TASK_STATES, TERMINAL_STATES } from "./states";
import { TRANSITIONS, checkTransition } from "./state-machine";

describe("task state machine", () => {
  it("defines transitions for every state and only targets known states", () => {
    for (const s of TASK_STATES) {
      expect(TRANSITIONS[s]).toBeDefined();
      for (const t of TRANSITIONS[s]) expect(TASK_STATES).toContain(t);
    }
  });

  it("terminal states have no outgoing transitions and reject changes", () => {
    for (const s of TERMINAL_STATES) {
      expect(TRANSITIONS[s]).toHaveLength(0);
      const r = checkTransition(s, "UNDERSTANDING", { actor: "operator" });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.reason).toBe("TERMINAL_STATE");
    }
  });

  it("allows the happy path for a find-and-book task", () => {
    const path = [
      ["CREATED", "UNDERSTANDING", { actor: "system" }],
      ["UNDERSTANDING", "PLANNED", { actor: "ai" }],
      ["PLANNED", "DISCOVERY", { actor: "system" }],
      ["DISCOVERY", "OPTIONS_READY", { actor: "system" }],
      ["OPTIONS_READY", "AWAITING_APPROVAL", { actor: "user" }],
      ["AWAITING_APPROVAL", "APPROVED", { actor: "user", hasValidApproval: true }],
      ["APPROVED", "EXECUTING", { actor: "system" }],
      ["EXECUTING", "WAITING_FOR_PROVIDER", { actor: "system" }],
      ["WAITING_FOR_PROVIDER", "CONFIRMED", { actor: "provider" }],
      ["CONFIRMED", "IN_PROGRESS", { actor: "provider" }],
      ["IN_PROGRESS", "COMPLETED", { actor: "user", userConfirmedCompletion: true }],
    ] as const;
    for (const [from, to, ctx] of path) {
      expect(checkTransition(from, to, ctx), `${from}→${to}`).toMatchObject({ ok: true });
    }
  });

  it("rejects arbitrary jumps", () => {
    expect(checkTransition("CREATED", "COMPLETED", { actor: "user", userConfirmedCompletion: true })).toMatchObject({
      ok: false,
      reason: "NOT_ALLOWED",
    });
    expect(checkTransition("DISCOVERY", "CONFIRMED", { actor: "system" })).toMatchObject({ ok: false });
    expect(checkTransition("OPTIONS_READY", "EXECUTING", { actor: "system" })).toMatchObject({ ok: false });
  });

  it("only the user can approve, and only with a recorded approval", () => {
    for (const actor of ["ai", "system", "operator", "provider"] as const) {
      expect(checkTransition("AWAITING_APPROVAL", "APPROVED", { actor, hasValidApproval: true })).toMatchObject({
        ok: false,
        reason: "ACTOR_NOT_PERMITTED",
      });
    }
    expect(checkTransition("AWAITING_APPROVAL", "APPROVED", { actor: "user" })).toMatchObject({
      ok: false,
      reason: "APPROVAL_REQUIRED",
    });
  });

  it("the AI cannot route around a pending approval", () => {
    expect(checkTransition("AWAITING_APPROVAL", "OPTIONS_READY", { actor: "ai" })).toMatchObject({ ok: false });
    expect(checkTransition("AWAITING_APPROVAL", "OPTIONS_READY", { actor: "user" })).toMatchObject({ ok: true });
  });

  it("only the customer can return to the plan to ask more providers", () => {
    for (const from of ["WAITING_FOR_PROVIDER", "OPTIONS_READY"] as const) {
      expect(checkTransition(from, "PLANNED", { actor: "user" })).toMatchObject({ ok: true });
      for (const actor of ["ai", "system", "operator", "provider"] as const) {
        expect(checkTransition(from, "PLANNED", { actor })).toMatchObject({ ok: false, reason: "ACTOR_NOT_PERMITTED" });
      }
    }
    // Not from states where nothing was sent yet or that are under way.
    expect(checkTransition("CONFIRMED", "PLANNED", { actor: "user" })).toMatchObject({ ok: false, reason: "NOT_ALLOWED" });
    expect(checkTransition("EXECUTING", "PLANNED", { actor: "user" })).toMatchObject({ ok: false, reason: "NOT_ALLOWED" });
  });

  it("execution directly from a plan needs an approval or low-risk clearance", () => {
    expect(checkTransition("PLANNED", "EXECUTING", { actor: "system" })).toMatchObject({ ok: false });
    expect(checkTransition("PLANNED", "EXECUTING", { actor: "system", hasValidApproval: true })).toMatchObject({
      ok: true,
    });
  });

  it("completion must be verified and can never be set by the AI", () => {
    expect(checkTransition("IN_PROGRESS", "COMPLETED", { actor: "operator" })).toMatchObject({
      ok: false,
      reason: "COMPLETION_UNVERIFIED",
    });
    expect(checkTransition("IN_PROGRESS", "COMPLETED", { actor: "operator", hasCompletionEvidence: true })).toMatchObject(
      { ok: true },
    );
    expect(
      checkTransition("IN_PROGRESS", "COMPLETED", { actor: "ai", hasCompletionEvidence: true, userConfirmedCompletion: true }),
    ).toMatchObject({ ok: false, reason: "ACTOR_NOT_PERMITTED" });
  });

  it("failed tasks can be retried but never jump to completed", () => {
    expect(checkTransition("FAILED", "UNDERSTANDING", { actor: "user" })).toMatchObject({ ok: true });
    expect(checkTransition("FAILED", "COMPLETED", { actor: "operator", hasCompletionEvidence: true })).toMatchObject({
      ok: false,
    });
  });
});
