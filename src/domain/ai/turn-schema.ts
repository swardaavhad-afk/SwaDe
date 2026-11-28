import { z } from "zod";
import { INTENTS, SERVICE_CATEGORIES } from "@/domain/intents/catalog";

/**
 * The structured output the AI model must return for one assistant turn.
 *
 * The model only EXTRACTS and DRAFTS. Code decides everything consequential:
 * which details are still missing, task state changes, and whether the reply
 * is safe to show (see turn-outcome.ts and reply-guard.ts).
 *
 * Kept to plain JSON-schema features (strings, numbers, booleans, enums,
 * nullable) so it works with constrained structured outputs.
 */
const CATEGORY_IDS = SERVICE_CATEGORIES.map((c) => c.id) as [string, ...string[]];

export const extractedRequirementsSchema = z.object({
  location: z.string().nullable().describe("Area/locality and city where the service is needed, as the user stated it"),
  timing: z.string().nullable().describe("When the user wants it, in the user's words (e.g. 'tomorrow morning')"),
  budget_inr: z.number().nullable().describe("Maximum budget in Indian rupees if stated"),
  scope: z.string().nullable().describe("What exactly needs doing: size, problem, quantity, requirements"),
  pickup_address: z.string().nullable().describe("Pickup location for errands/deliveries"),
  drop_address: z.string().nullable().describe("Drop/delivery location for errands/deliveries"),
  quantity: z.number().nullable().describe("How many options or quotations the user wants, if stated"),
});
export type ExtractedRequirements = z.infer<typeof extractedRequirementsSchema>;

export const assistantTurnSchema = z.object({
  intent: z.enum(INTENTS),
  category: z.enum(CATEGORY_IDS).nullable(),
  supported: z.boolean().describe("false only if SwaDe clearly should not or cannot help with this kind of request"),
  unsupported_reason: z.string().nullable(),
  requirements: extractedRequirementsSchema,
  next_question: z
    .string()
    .nullable()
    .describe("ONE short clarifying question for the most important missing detail, or null if nothing is missing"),
  reply: z.string().describe("The message to show the user. Plain text, at most 4 short sentences."),
});
export type AssistantTurn = z.infer<typeof assistantTurnSchema>;

export const EMPTY_REQUIREMENTS: ExtractedRequirements = {
  location: null,
  timing: null,
  budget_inr: null,
  scope: null,
  pickup_address: null,
  drop_address: null,
  quantity: null,
};
