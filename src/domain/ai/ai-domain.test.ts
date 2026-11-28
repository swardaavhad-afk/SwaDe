import { describe, expect, it } from "vitest";
import { checkTransition } from "@/domain/tasks/state-machine";
import { TASK_STATES, TERMINAL_STATES, type TaskState } from "@/domain/tasks/states";
import { buildChatTurns, CONTEXT_LIMITS, stateSummary } from "./context";
import { estimateCostMicros } from "./pricing";
import { checkReply, SAFE_FALLBACK_REPLY, sanitizeReply } from "./reply-guard";
import { decideTurn, mergeRequirements, missingFields, planTransitions } from "./turn-outcome";
import { assistantTurnSchema, EMPTY_REQUIREMENTS, type AssistantTurn } from "./turn-schema";

const turn = (over: Partial<AssistantTurn> = {}): AssistantTurn => ({
  intent: "find_and_book",
  category: "plumbing",
  supported: true,
  unsupported_reason: null,
  requirements: { ...EMPTY_REQUIREMENTS },
  next_question: null,
  reply: "Got it. Which area are you in?",
  ...over,
});

describe("reply guard", () => {
  it.each([
    "I've booked a plumber for 10am tomorrow.",
    "Your booking is confirmed!",
    "I have contacted three painters for you.",
    "The technician has accepted and is on his way.",
    "Here are verified providers near you.",
    "Your task is complete.",
    "I'll call the provider now.",
  ])("blocks overclaiming: %s", (reply) => {
    expect(checkReply(reply, []).ok).toBe(false);
  });

  it.each([
    "Got it. Which area of Pune are you in?",
    "When would you like the repair done?",
    "I'll send you a summary of what I've noted.",
    "Nothing has been booked yet. What's your budget?",
  ])("allows honest replies: %s", (reply) => {
    expect(checkReply(reply, []).ok).toBe(true);
  });

  it("blocks invented prices but allows echoing the user's own budget", () => {
    expect(checkReply("This usually costs ₹1,200.", ["fix my tap"]).ok).toBe(false);
    expect(checkReply("Noted your budget of ₹1,500.", ["budget ₹1,500"]).ok).toBe(true);
  });

  it("blocks links and phone numbers", () => {
    expect(checkReply("See https://example.com", []).ok).toBe(false);
    expect(checkReply("Call 98765 43210", []).ok).toBe(false);
  });

  it("sanitizes and clamps", () => {
    expect(sanitizeReply("  hi\u0007  ")).toBe("hi");
    expect(sanitizeReply("x".repeat(2000)).length).toBeLessThanOrEqual(900);
  });
});

describe("requirements merging and missing fields", () => {
  it("keeps known values and adds new non-empty ones", () => {
    const merged = mergeRequirements(
      { ...EMPTY_REQUIREMENTS, location: "Kothrud, Pune" },
      { ...EMPTY_REQUIREMENTS, timing: "tomorrow morning", location: "  ", budget_inr: 0 },
    );
    expect(merged.location).toBe("Kothrud, Pune");
    expect(merged.timing).toBe("tomorrow morning");
    expect(merged.budget_inr).toBeNull();
  });

  it("computes missing fields from the intent, in code", () => {
    expect(missingFields("find_and_book", { ...EMPTY_REQUIREMENTS, location: "Pune" })).toEqual(["timing"]);
    expect(missingFields("arrange_task", EMPTY_REQUIREMENTS)).toEqual(["pickup_address", "drop_address", "timing"]);
    expect(missingFields("general_research", EMPTY_REQUIREMENTS)).toEqual([]);
  });
});

describe("planned transitions", () => {
  it("only ever produces transitions the state machine allows for the AI", () => {
    for (const s of TASK_STATES) {
      if (TERMINAL_STATES.has(s)) continue;
      for (const missing of [[], ["location"]] as const) {
        let cur: TaskState = s;
        for (const next of planTransitions(s, [...missing])) {
          expect(checkTransition(cur, next, { actor: "ai" }).ok, `${cur}→${next}`).toBe(true);
          cur = next;
        }
      }
    }
  });

  it("asks for information or stays understanding when complete", () => {
    expect(planTransitions("CREATED", ["location"])).toEqual(["UNDERSTANDING", "NEEDS_INFORMATION"]);
    expect(planTransitions("CREATED", [])).toEqual(["UNDERSTANDING"]);
    expect(planTransitions("NEEDS_INFORMATION", [])).toEqual(["UNDERSTANDING"]);
    expect(planTransitions("NEEDS_INFORMATION", ["timing"])).toEqual(["UNDERSTANDING", "NEEDS_INFORMATION"]);
    expect(planTransitions("UNDERSTANDING", [])).toEqual([]);
  });
});

describe("decideTurn", () => {
  it("marks requirements complete when nothing is missing", () => {
    const out = decideTurn({
      currentState: "NEEDS_INFORMATION",
      previous: { ...EMPTY_REQUIREMENTS, location: "Baner, Pune" },
      turn: turn({ requirements: { ...EMPTY_REQUIREMENTS, timing: "Saturday 10am" } }),
      userTexts: [],
    });
    expect(out.requirementsComplete).toBe(true);
    expect(out.transitions).toEqual(["UNDERSTANDING"]);
  });

  it("replaces an overclaiming reply with the safe fallback", () => {
    const out = decideTurn({
      currentState: "CREATED",
      previous: null,
      turn: turn({ reply: "Great news, I've booked Ramesh Plumbing for you." }),
      userTexts: ["find a plumber"],
    });
    expect(out.reply).toBe(SAFE_FALLBACK_REPLY);
    expect(out.replyGuarded).toBe(true);
  });

  it("never closes or advances a task the model calls unsupported", () => {
    const out = decideTurn({
      currentState: "CREATED",
      previous: null,
      turn: turn({ supported: false, unsupported_reason: "Medical diagnosis", intent: "general_research" }),
      userTexts: [],
    });
    expect(out.transitions).toEqual([]);
    expect(out.intent).toBe("unsupported");
    expect(out.requirementsComplete).toBe(false);
  });
});

describe("context building", () => {
  it("starts and ends with a user turn and merges system notes", () => {
    const turns = buildChatTurns([
      { role: "assistant", content: "orphan" },
      { role: "user", content: "fix my tap" },
      { role: "assistant", content: "Which area?" },
      { role: "system", content: "You cancelled" },
      { role: "user", content: "Kothrud" },
    ]);
    expect(turns[0]!.role).toBe("user");
    expect(turns[turns.length - 1]!.role).toBe("user");
    expect(turns[turns.length - 1]!.content).toContain("[Note from SwaDe system: You cancelled]");
    expect(turns[turns.length - 1]!.content).toContain("Kothrud");
  });

  it("keeps only the newest messages within the budget", () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ role: (i % 2 ? "assistant" : "user") as "user" | "assistant", content: `m${i} ${"x".repeat(500)}` }));
    const turns = buildChatTurns(many);
    const total = turns.reduce((n, t) => n + t.content.length, 0);
    expect(total).toBeLessThanOrEqual(CONTEXT_LIMITS.maxChars + 100);
    expect(turns.some((t) => t.content.includes("m58"))).toBe(true);
    expect(turns.some((t) => t.content.includes("m0 "))).toBe(false);
  });

  it("summarises known facts", () => {
    const s = stateSummary({ known: { ...EMPTY_REQUIREMENTS, location: "Pune" }, quickRead: null, savedArea: "Kothrud, Pune" });
    expect(s).toContain("location=Pune");
    expect(s).toContain("Kothrud, Pune");
  });
});

describe("pricing", () => {
  it("estimates cost in micro-dollars", () => {
    // 1000 input + 200 output on Haiku 5.5: (1000*0.1 + 200*0.5)/1e6 USD = 0.0002 USD = 200 micros
    expect(estimateCostMicros("claude-haiku-5-5", { inputTokens: 1000, outputTokens: 200, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBe(200);
    expect(estimateCostMicros("unknown-model", { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBeNull();
  });
});

describe("assistant turn schema", () => {
  it("accepts a well-formed turn and rejects unknown categories", () => {
    expect(assistantTurnSchema.safeParse(turn()).success).toBe(true);
    expect(assistantTurnSchema.safeParse(turn({ category: "spaceships" as never })).success).toBe(false);
  });
});
