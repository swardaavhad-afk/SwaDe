import { z } from "zod";

/**
 * Category-specific request fields, configured per category in the database
 * (service_categories.request_fields). One generic validator and renderer
 * serves every category: adding a field or a category needs no code.
 */

export const requestFieldSchema = z.discriminatedUnion("type", [
  z.object({ key: z.string().regex(/^[a-z_]{2,40}$/), label: z.string().min(1).max(80), type: z.literal("text") }),
  z.object({
    key: z.string().regex(/^[a-z_]{2,40}$/),
    label: z.string().min(1).max(80),
    type: z.literal("number"),
    min: z.number().int().optional(),
    max: z.number().int().optional(),
  }),
  z.object({
    key: z.string().regex(/^[a-z_]{2,40}$/),
    label: z.string().min(1).max(80),
    type: z.literal("select"),
    options: z.array(z.string().min(1).max(60)).min(1).max(30),
  }),
]);
export type RequestField = z.infer<typeof requestFieldSchema>;

/** Parse a category's field config defensively: invalid entries are dropped, never trusted. */
export function parseRequestFields(raw: unknown): RequestField[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((f) => {
    const r = requestFieldSchema.safeParse(f);
    return r.success ? [r.data] : [];
  });
}

export type CategoryDetails = Record<string, string | number>;

/**
 * Validate user input against the category's fields. All fields are optional
 * (they enrich the request and the brief); unknown keys are ignored.
 */
export function validateCategoryDetails(
  fields: RequestField[],
  input: Record<string, string | undefined>,
): { ok: true; values: CategoryDetails } | { ok: false; errors: Record<string, string> } {
  const values: CategoryDetails = {};
  const errors: Record<string, string> = {};
  for (const f of fields) {
    const raw = (input[`detail_${f.key}`] ?? "").trim().replace(/[\u0000-\u001F\u007F]/g, "");
    if (!raw) continue;
    if (f.type === "text") {
      if (raw.length > 120) errors[`detail_${f.key}`] = "Please keep it under 120 characters.";
      else values[f.key] = raw.replace(/\s+/g, " ");
    } else if (f.type === "number") {
      const n = Number(raw.replace(/,/g, ""));
      if (!Number.isInteger(n) || (f.min !== undefined && n < f.min) || (f.max !== undefined && n > f.max)) {
        errors[`detail_${f.key}`] =
          f.min !== undefined && f.max !== undefined ? `Enter a whole number from ${f.min} to ${f.max}.` : "Enter a whole number.";
      } else values[f.key] = n;
    } else {
      if (!f.options.includes(raw)) errors[`detail_${f.key}`] = "Choose one of the options.";
      else values[f.key] = raw;
    }
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, values };
}

/** "Label: value" lines for briefs and summaries (only fields that have values). */
export function describeDetails(fields: RequestField[], values: CategoryDetails | null | undefined): string[] {
  if (!values) return [];
  return fields.filter((f) => values[f.key] !== undefined && values[f.key] !== "").map((f) => `${f.label}: ${values[f.key]}`);
}
