import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SERVICE_CATEGORIES } from "@/domain/intents/catalog";
import { describeDetails, parseRequestFields, validateCategoryDetails } from "./request-fields";

const dir = join(process.cwd(), "supabase", "migrations");
const sql = readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .map((f) => readFileSync(join(dir, f), "utf8"))
  .join("\n");

/** Rows of the seeded catalog: (id, label, description, sort, active, request_fields). */
function seededCategories() {
  const block = /-- BEGIN CATEGORIES[\s\S]*?-- END CATEGORIES/.exec(sql)?.[0] ?? "";
  return [...block.matchAll(/\('([a-z_]+)',\s*'((?:[^']|'')+)',\s*(?:null|'(?:[^']|'')*'),\s*(\d+),\s*(true|false),\s*'((?:[^']|'')*)'\)/g)].map((m) => ({
    id: m[1]!,
    label: m[2]!.replace(/''/g, "'"),
    active: m[4] === "true",
    fields: JSON.parse(m[5]!.replace(/''/g, "'")) as unknown,
  }));
}

describe("service catalog: code ↔ database parity", () => {
  const seeded = seededCategories();

  it("seeds the founder's 12 pilot categories as active", () => {
    expect(seeded.filter((c) => c.active).map((c) => c.id)).toEqual([
      "plumbing",
      "electrical",
      "ac_repair",
      "appliance_repair",
      "carpentry",
      "painting",
      "cleaning",
      "pest_control",
      "ro_service",
      "cctv",
      "moving",
      "gardening",
    ]);
  });

  it("every code category exists in the database with the same label and directory flag", () => {
    for (const c of SERVICE_CATEGORIES) {
      const row = seeded.find((s) => s.id === c.id);
      expect(row, c.id).toBeDefined();
      expect(row!.label, c.id).toBe(c.label);
      expect(row!.active, c.id).toBe(c.directory);
    }
    expect(seeded.length).toBe(SERVICE_CATEGORIES.length);
  });

  it("every seeded request field config is valid", () => {
    for (const c of seeded) {
      const raw = c.fields as unknown[];
      expect(parseRequestFields(raw).length, c.id).toBe(raw.length);
    }
  });
});

describe("category request fields", () => {
  const fields = parseRequestFields([
    { key: "ac_type", label: "AC type", type: "select", options: ["Split", "Window"] },
    { key: "units", label: "Number of AC units", type: "number", min: 1, max: 20 },
    { key: "brand", label: "Brand", type: "text" },
    { key: "bad key!", label: "x", type: "text" }, // invalid config is dropped
  ]);

  it("drops invalid field config", () => {
    expect(fields.map((f) => f.key)).toEqual(["ac_type", "units", "brand"]);
  });

  it("validates values by type, all optional", () => {
    expect(validateCategoryDetails(fields, { detail_ac_type: "Split", detail_units: "2", detail_brand: "  Voltas  " })).toEqual({
      ok: true,
      values: { ac_type: "Split", units: 2, brand: "Voltas" },
    });
    expect(validateCategoryDetails(fields, {})).toEqual({ ok: true, values: {} });
  });

  it("rejects values outside the configuration", () => {
    const r = validateCategoryDetails(fields, { detail_ac_type: "Tower", detail_units: "50" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.detail_ac_type).toBe("Choose one of the options.");
      expect(r.errors.detail_units).toBe("Enter a whole number from 1 to 20.");
    }
  });

  it("describes filled fields for the brief", () => {
    expect(describeDetails(fields, { ac_type: "Split", units: 2 })).toEqual(["AC type: Split", "Number of AC units: 2"]);
    expect(describeDetails(fields, null)).toEqual([]);
  });
});
