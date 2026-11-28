import { describe, expect, it } from "vitest";
import { assistantTurnSchema } from "@/domain/ai/turn-schema";
import { classifyGeminiError, toGeminiSchema } from "./gemini-helpers";

describe("toGeminiSchema", () => {
  const schema = toGeminiSchema(assistantTurnSchema);

  it("produces an object schema with every field required and no $schema key", () => {
    expect(schema.$schema).toBeUndefined();
    expect(schema.type).toBe("object");
    expect(schema.required).toEqual(
      expect.arrayContaining(["intent", "category", "supported", "unsupported_reason", "requirements", "next_question", "reply"]),
    );
  });

  it("keeps enums and field descriptions the model relies on", () => {
    const props = schema.properties as Record<string, Record<string, unknown>>;
    expect(JSON.stringify(props.intent)).toContain("find_and_book");
    expect(JSON.stringify(props.requirements)).toContain("Indian rupees");
  });
});

describe("classifyGeminiError", () => {
  const withStatus = (status: number) => Object.assign(new Error("x"), { status });
  it.each([
    [429, "rate_limited", true],
    [401, "auth", false],
    [403, "auth", false],
    [400, "bad_request", false],
    [404, "bad_request", false],
    [408, "timeout", true],
    [500, "unavailable", true],
    [503, "unavailable", true],
  ])("HTTP %i → %s", (status, code, retryable) => {
    expect(classifyGeminiError(withStatus(status))).toEqual({ code, retryable });
  });

  it("maps timeouts and connection errors by class name", () => {
    class APIConnectionTimeoutError extends Error {}
    class APIConnectionError extends Error {}
    expect(classifyGeminiError(new APIConnectionTimeoutError())).toEqual({ code: "timeout", retryable: true });
    expect(classifyGeminiError(new APIConnectionError())).toEqual({ code: "unavailable", retryable: true });
  });

  it("treats unknown errors as non-retryable", () => {
    expect(classifyGeminiError(new Error("weird"))).toEqual({ code: "unavailable", retryable: false });
    expect(classifyGeminiError(null)).toEqual({ code: "unavailable", retryable: false });
  });
});
