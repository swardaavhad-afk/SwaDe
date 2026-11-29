import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  canMoveIssue,
  categoriesFor,
  checkUpload,
  defaultSeverity,
  ISSUE_TRANSITIONS,
  isOverdue,
  LIMITS,
  OUTCOME_LABELS,
  reportSchema,
  reportWindowOpen,
  resolveSchema,
  slaDueAt,
  sniffImage,
  STATUS_LABELS,
  type IssueStatus,
} from "./issues";

const now = new Date("2026-11-29T10:00:00Z");

describe("who can report what", () => {
  it("customers report work and provider problems; providers report customer problems", () => {
    expect(categoriesFor("customer", true)).toContain("work_not_done");
    expect(categoriesFor("customer", true)).toContain("provider_no_show");
    expect(categoriesFor("customer", true)).not.toContain("customer_no_show");
    expect(categoriesFor("provider", true)).toContain("customer_no_show");
    expect(categoriesFor("provider", true)).not.toContain("work_not_done");
  });
  it("without a booking, only general concerns", () => {
    expect(categoriesFor("customer", false)).toEqual(["conduct", "safety", "other"]);
  });
  it("everyone can raise safety and conduct concerns", () => {
    for (const [role, b] of [["customer", true], ["customer", false], ["provider", true]] as const) {
      expect(categoriesFor(role, b)).toEqual(expect.arrayContaining(["safety", "conduct"]));
    }
  });
});

describe("severity and SLA", () => {
  it("safety is always urgent; no-shows and work not done are high", () => {
    expect(defaultSeverity("safety")).toBe("urgent");
    expect(defaultSeverity("work_not_done")).toBe("high");
    expect(defaultSeverity("customer_no_show")).toBe("high");
    expect(defaultSeverity("delay")).toBe("normal");
  });
  it("first response is due 2 / 8 / 24 / 72 hours after the report", () => {
    expect(slaDueAt("urgent", now)).toBe("2026-11-29T12:00:00.000Z");
    expect(slaDueAt("high", now)).toBe("2026-11-29T18:00:00.000Z");
    expect(slaDueAt("normal", now)).toBe("2026-11-30T10:00:00.000Z");
    expect(slaDueAt("low", now)).toBe("2026-12-02T10:00:00.000Z");
  });
  it("is overdue only while open and before any team response", () => {
    const due = "2026-11-29T09:00:00Z";
    expect(isOverdue({ status: "open", firstResponseAt: null, slaDueAt: due }, now)).toBe(true);
    expect(isOverdue({ status: "open", firstResponseAt: "2026-11-29T08:00:00Z", slaDueAt: due }, now)).toBe(false);
    expect(isOverdue({ status: "resolved", firstResponseAt: null, slaDueAt: due }, now)).toBe(false);
    expect(isOverdue({ status: "open", firstResponseAt: null, slaDueAt: "2026-11-29T11:00:00Z" }, now)).toBe(false);
  });
  it("completed bookings can be reported for 14 days", () => {
    expect(reportWindowOpen("2026-11-20T10:00:00Z", now)).toBe(true);
    expect(reportWindowOpen("2026-11-10T10:00:00Z", now)).toBe(false);
    expect(reportWindowOpen(null, now)).toBe(true);
  });
});

describe("issue status machine", () => {
  it("closed is final; resolving needs no shortcut from escalated to closed", () => {
    expect(ISSUE_TRANSITIONS.closed).toEqual([]);
    expect(canMoveIssue("escalated", "closed")).toBe(false);
    expect(canMoveIssue("escalated", "resolved")).toBe(true);
  });
  it("resolved can be closed or reopened, nothing else", () => {
    expect([...ISSUE_TRANSITIONS.resolved].sort()).toEqual(["closed", "under_review"]);
    expect(canMoveIssue("resolved", "open")).toBe(false);
  });
  it("nothing returns to open, and no status moves to itself", () => {
    for (const from of Object.keys(ISSUE_TRANSITIONS) as IssueStatus[]) {
      expect(ISSUE_TRANSITIONS[from]).not.toContain("open");
      expect(canMoveIssue(from, from)).toBe(false);
    }
  });
  it("matches the database guard in the migration", () => {
    const sql = readFileSync(join(process.cwd(), "supabase", "migrations", "20261129210000_issues.sql"), "utf8");
    // Each rule in issues_guard() names its targets; check every TS transition appears in the guard's branch for that source.
    expect(sql).toMatch(/old\.status = 'open' and new\.status in \('under_review', 'awaiting_customer', 'awaiting_provider', 'escalated', 'resolved', 'closed'\)/);
    expect(sql).toMatch(/old\.status in \('under_review', 'awaiting_customer', 'awaiting_provider'\)\s+and new\.status in \('under_review', 'awaiting_customer', 'awaiting_provider', 'escalated', 'resolved', 'closed'\)/);
    expect(sql).toMatch(/old\.status = 'escalated' and new\.status in \('under_review', 'awaiting_customer', 'awaiting_provider', 'resolved'\)/);
    expect(sql).toMatch(/old\.status = 'resolved' and new\.status in \('closed', 'under_review'\)/);
    expect([...ISSUE_TRANSITIONS.open].sort()).toEqual(["awaiting_customer", "awaiting_provider", "closed", "escalated", "resolved", "under_review"]);
    expect([...ISSUE_TRANSITIONS.escalated].sort()).toEqual(["awaiting_customer", "awaiting_provider", "resolved", "under_review"]);
  });
  it("labels every status", () => {
    for (const s of Object.keys(ISSUE_TRANSITIONS) as IssueStatus[]) expect(STATUS_LABELS[s]).toBeTruthy();
  });
});

describe("honest outcomes", () => {
  it("never promise refunds, compensation or penalties", () => {
    for (const label of Object.values(OUTCOME_LABELS)) expect(label).not.toMatch(/refund|compensat|penalt|money back|credit/i);
  });
  it("a resolution needs an outcome and an explanation", () => {
    expect(resolveSchema.safeParse({ outcome: "no_fault_found", note: "short" }).success).toBe(false);
    expect(resolveSchema.safeParse({ outcome: "nope", note: "A long enough explanation." }).success).toBe(false);
    expect(resolveSchema.safeParse({ outcome: "provider_to_return", note: "The provider will return on Monday." }).success).toBe(true);
  });
});

describe("report validation", () => {
  it("needs a category, a title and a description; photos shared by default", () => {
    expect(reportSchema.safeParse({ category: "work_not_done", summary: "Tap", description: "Still leaking" }).success).toBe(false);
    const ok = reportSchema.parse({ category: "work_not_done", summary: "Tap still leaking", description: "The leak is back the same evening." });
    expect(ok.shareEvidence).toBe(true);
    expect(reportSchema.parse({ category: "other", summary: "Something odd", description: "Details of what happened.", shareEvidence: "no" }).shareEvidence).toBe(false);
    expect(reportSchema.safeParse({ category: "fraud", summary: "Something odd", description: "Details of what happened." }).success).toBe(false);
  });
});

describe("uploads", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
  const webp = new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBP")]);
  it("reads the real type from the bytes", () => {
    expect(sniffImage(jpeg)).toBe("image/jpeg");
    expect(sniffImage(png)).toBe("image/png");
    expect(sniffImage(webp)).toBe("image/webp");
  });
  it("rejects other files whatever their name or declared type", () => {
    expect(sniffImage(new Uint8Array(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'>")))).toBeNull();
    expect(sniffImage(new Uint8Array(Buffer.from("GIF89a....")))).toBeNull();
    expect(sniffImage(new Uint8Array(Buffer.from("%PDF-1.7")))).toBeNull();
    expect(checkUpload(new Uint8Array(Buffer.from("<html><script>")))).toMatchObject({ ok: false });
  });
  it("enforces size", () => {
    expect(checkUpload(new Uint8Array(0))).toMatchObject({ ok: false });
    const big = new Uint8Array(LIMITS.maxFileBytes + 1);
    big.set(jpeg);
    expect(checkUpload(big)).toMatchObject({ ok: false, message: expect.stringContaining("3 MB") });
    expect(checkUpload(jpeg)).toEqual({ ok: true, type: "image/jpeg" });
  });
});
