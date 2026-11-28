import { z } from "zod";
import type { ExtractedRequirements } from "@/domain/ai/turn-schema";
import { EMPTY_REQUIREMENTS } from "@/domain/ai/turn-schema";

/**
 * The "Add the missing details" form. User-authored requirements, validated
 * on the server. Empty fields mean "not provided"; values replace what was
 * known before (the user is the authority on their own task).
 */
const text = (min: number, max: number, msg: string) =>
  z
    .string()
    .trim()
    .transform((s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/\s+/g, " "))
    .pipe(z.union([z.literal(""), z.string().min(min, msg).max(max, `Please keep it under ${max} characters.`)]))
    .optional()
    .transform((v) => (v ? v : null));

const number = (min: number, max: number, msg: string) =>
  z
    .string()
    .trim()
    .optional()
    .transform((v, ctx) => {
      if (!v) return null;
      const n = Number(v.replace(/[,₹\s]/g, ""));
      if (!Number.isFinite(n) || n < min || n > max) {
        ctx.addIssue({ code: "custom", message: msg });
        return z.NEVER;
      }
      return Math.round(n);
    });

export const requirementsInputSchema = z.object({
  location: text(2, 200, "Add your area and city."),
  timing: text(2, 120, "Say when you need it."),
  scope: text(3, 1000, "Describe what needs doing."),
  pickup_address: text(3, 300, "Add the pickup address or area."),
  drop_address: text(3, 300, "Add the delivery address or area."),
  budget_inr: number(100, 10_000_000, "Enter a budget in rupees, like 5000."),
  quantity: number(1, 10, "Choose between 1 and 10."),
});

export type RequirementsInput = z.output<typeof requirementsInputSchema>;

/**
 * Starting requirements from the rule-based quick read (no AI). Only details
 * the user actually wrote: "near me" is not a location, so it isn't seeded.
 */
export function seedRequirementsFromQuickRead(read: {
  detected: { timing: string | null; budgetInr: number | null; location: string | null; quantity: number | null };
}): ExtractedRequirements {
  return {
    ...EMPTY_REQUIREMENTS,
    location: read.detected.location && read.detected.location !== "near you" ? read.detected.location : null,
    timing: read.detected.timing,
    budget_inr: read.detected.budgetInr,
    quantity: read.detected.quantity,
  };
}

/** Apply a form submission: submitted fields replace known values; omitted fields are kept. */
export function applyRequirementsInput(
  known: ExtractedRequirements | null,
  input: RequirementsInput,
  submittedFields: ReadonlySet<keyof ExtractedRequirements>,
): ExtractedRequirements {
  const out: ExtractedRequirements = { ...(known ?? EMPTY_REQUIREMENTS) };
  for (const key of Object.keys(EMPTY_REQUIREMENTS) as (keyof ExtractedRequirements)[]) {
    if (submittedFields.has(key)) (out as Record<string, unknown>)[key] = input[key];
  }
  return out;
}
