import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TRANSITIONS } from "./state-machine";
import { TASK_STATES } from "./states";

/**
 * The database enforces the same transitions as the TypeScript state machine.
 * This test fails if the two ever drift apart.
 */
const migrationsDir = join(process.cwd(), "supabase", "migrations");
const sql = readdirSync(migrationsDir)
  .filter((f) => f.endsWith(".sql"))
  .map((f) => readFileSync(join(migrationsDir, f), "utf8"))
  .join("\n");

describe("SQL ↔ TypeScript task state parity", () => {
  it("task_state enum matches TASK_STATES in order", () => {
    const m = /create type public\.task_state as enum \(([\s\S]*?)\);/.exec(sql);
    expect(m).not.toBeNull();
    const values = [...m![1]!.matchAll(/'([A-Z_]+)'/g)].map((x) => x[1]);
    expect(values).toEqual([...TASK_STATES]);
  });

  it("seeded transitions equal TRANSITIONS", () => {
    // Transitions may be added across several migrations: collect every BEGIN/END block.
    const blocks = [...sql.matchAll(/-- BEGIN TRANSITIONS[\s\S]*?-- END TRANSITIONS/g)].map((m) => m[0]);
    expect(blocks.length).toBeGreaterThan(0);
    const pairs = new Set(
      blocks.flatMap((b) => [...b.matchAll(/\('([A-Z_]+)',\s*'([A-Z_]+)'\)/g)].map((x) => `${x[1]}>${x[2]}`)),
    );
    const expected = new Set(
      Object.entries(TRANSITIONS).flatMap(([from, tos]) => tos.map((to) => `${from}>${to}`)),
    );
    expect([...pairs].sort()).toEqual([...expected].sort());
  });
});

describe("SQL ↔ TypeScript quote limits", () => {
  it("quote_requests_cap() uses MAX_PROVIDERS_PER_TASK", async () => {
    const { MAX_PROVIDERS_PER_TASK } = await import("@/domain/quotes/quotes");
    const fn = /function public\.quote_requests_cap\(\)[\s\S]*?if n >= (\d+) then/.exec(sql);
    expect(fn).not.toBeNull();
    expect(Number(fn![1])).toBe(MAX_PROVIDERS_PER_TASK);
  });
});
