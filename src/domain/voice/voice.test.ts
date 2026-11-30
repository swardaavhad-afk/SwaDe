import { describe, expect, it } from "vitest";
import { parseBudgetAnswer, parseConfirmation, questionFor, resolveLocale, routeUtterance, speakable, stripWakePhrase } from "./voice";

describe("wake phrase", () => {
  it("strips 'Hey SwaDe' and common recogniser spellings", () => {
    expect(stripWakePhrase("Hey SwaDe, find an electrician near me")).toBe("find an electrician near me");
    expect(stripWakePhrase("hey suede my AC isn't cooling")).toBe("my AC isn't cooling");
    expect(stripWakePhrase("Hey sway day, show me the quotes")).toBe("show me the quotes");
    expect(stripWakePhrase("find a plumber")).toBe("find a plumber");
  });
});

describe("routing to existing capabilities", () => {
  const kind = (t: string) => routeUtterance(t).kind;
  it("service problems and requests go to the shared task engine", () => {
    for (const t of [
      "Hey SwaDe, find an electrician near me",
      "my AC isn't cooling",
      "find someone to fix my leaking tap",
      "my refrigerator has stopped cooling",
    ]) {
      expect(routeUtterance(t)).toMatchObject({ kind: "new_request" });
    }
    expect(routeUtterance("Hey SwaDe, my AC isn't cooling")).toEqual({ kind: "new_request", text: "my AC isn't cooling" });
  });
  it("status, quotes, reschedule, cancel, report and help are recognised", () => {
    expect(routeUtterance("what's happening with my booking?")).toEqual({ kind: "status", about: "booking" });
    expect(routeUtterance("any update?")).toEqual({ kind: "status", about: "task" });
    expect(kind("show me the quotes")).toBe("quotes");
    expect(kind("I want to reschedule")).toBe("reschedule");
    expect(kind("can we move the visit")).toBe("reschedule");
    expect(kind("cancel my booking")).toBe("cancel");
    expect(kind("report a problem with my service")).toBe("report_problem");
    expect(kind("the plumber didn't come")).toBe("report_problem");
    expect(kind("show my tasks")).toBe("list");
    expect(kind("what can you do")).toBe("help");
  });
  it("noise isn't treated as a request", () => {
    expect(kind("")).toBe("unclear");
    expect(kind("hmm")).toBe("unclear");
    expect(kind("Hey SwaDe")).toBe("unclear");
  });
});

describe("confirmation is strict", () => {
  it("only an unambiguous yes confirms", () => {
    for (const t of ["yes", "Yes.", "yes please", "confirm", "go ahead", "Hey SwaDe, yes confirm"]) expect(parseConfirmation(t), t).toBe("yes");
  });
  it("refusals are recognised", () => {
    for (const t of ["no", "not now", "cancel", "stop", "no thanks"]) expect(parseConfirmation(t), t).toBe("no");
  });
  it("mixed, hedged or unrelated speech is never a yes", () => {
    for (const t of ["yes but tomorrow", "yeah maybe", "I guess", "yes no", "sure why not later", "okay", "uh huh", "yes book the other one", ""]) {
      expect(parseConfirmation(t), t).toBe("unclear");
    }
  });
});

describe("spoken wording", () => {
  it("asks for each missing detail in plain words", () => {
    expect(questionFor("location")).toContain("area and city");
    expect(questionFor("timing")).toContain("When");
  });
  it("speakable text has no URLs or markdown and is bounded", () => {
    expect(speakable("See **this** at https://swade.in/x now")).toBe("See this at now");
    expect(speakable("word ".repeat(200)).length).toBeLessThanOrEqual(400);
  });
  it("budget answers", () => {
    expect(parseBudgetAnswer("about 2,000 rupees")).toBe(2000);
    expect(parseBudgetAnswer("5k")).toBe(5000);
    expect(parseBudgetAnswer("no budget")).toBe("none");
    expect(parseBudgetAnswer("cheap")).toBeNull();
  });
  it("unsupported locales fall back to English (India)", () => {
    expect(resolveLocale("hi-IN")).toBe("en-IN");
    expect(resolveLocale("fr")).toBe("en-IN");
    expect(resolveLocale("en-IN")).toBe("en-IN");
  });
});
