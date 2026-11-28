"use server";

import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { quickRead } from "@/domain/intents/quick-classifier";
import { requestTextSchema } from "@/domain/requests/request-schema";
import type { ExtractedRequirements } from "@/domain/ai/turn-schema";
import { fieldErrors } from "@/domain/auth/schemas";
import { requirementsInputSchema } from "@/domain/plans/requirements-input";
import { requireOnboardedUser } from "@/server/auth/dal";
import { fromForm, saveRequirements } from "./requirements";
import { addUserMessage, cancelTask, createTask, LIMITS } from "./service";

export type TaskFormState =
  | { status: "idle" }
  | { status: "error"; message: string; value?: string }
  | { status: "emergency"; value: string }
  | { status: "sent" };

const uuid = z.uuid();

const messageSchema = z
  .string()
  .trim()
  .min(1, "Write a message first.")
  .max(LIMITS.messageMaxLength, `Please keep it under ${LIMITS.messageMaxLength} characters.`)
  .transform((s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ""));

function field(formData: FormData, key: string): string {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
}

export async function createTaskAction(_prev: TaskFormState, formData: FormData): Promise<TaskFormState> {
  const { user } = await requireOnboardedUser("/app");
  const raw = field(formData, "request");
  const parsed = requestTextSchema.safeParse(raw);
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Invalid request.", value: raw };

  // Emergencies are never queued silently: the user must confirm it isn't one.
  if (quickRead(parsed.data).emergency && field(formData, "notEmergency") !== "yes") {
    return { status: "emergency", value: parsed.data };
  }

  const result = await createTask(user.id, parsed.data);
  if (!result.ok) return { status: "error", message: result.message, value: parsed.data };
  // The sidebar (workspace layout) lists tasks: invalidate it so the new task appears.
  revalidatePath("/app", "layout");
  redirect(`/app/tasks/${result.data.taskId}`);
}

export async function addMessageAction(_prev: TaskFormState, formData: FormData): Promise<TaskFormState> {
  const { user } = await requireOnboardedUser("/app");
  const taskId = field(formData, "taskId");
  if (!uuid.safeParse(taskId).success) return { status: "error", message: "We couldn't find that task." };
  const raw = field(formData, "content");
  const parsed = messageSchema.safeParse(raw);
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Invalid message.", value: raw };

  const result = await addUserMessage(user.id, taskId, parsed.data);
  if (!result.ok) return { status: "error", message: result.message, value: parsed.data };
  revalidatePath("/app", "layout"); // task order and status in the sidebar may change
  refresh();
  return { status: "sent" };
}

export async function cancelTaskAction(_prev: TaskFormState, formData: FormData): Promise<TaskFormState> {
  const { user } = await requireOnboardedUser("/app");
  const taskId = field(formData, "taskId");
  if (!uuid.safeParse(taskId).success) return { status: "error", message: "We couldn't find that task." };
  const result = await cancelTask(user.id, taskId);
  if (!result.ok) return { status: "error", message: result.message };
  revalidatePath("/app", "layout"); // moves from Active to Closed in the sidebar
  refresh();
  return { status: "sent" };
}

const REQUIREMENT_FIELDS: (keyof ExtractedRequirements)[] = [
  "location",
  "timing",
  "scope",
  "pickup_address",
  "drop_address",
  "budget_inr",
  "quantity",
];

export type RequirementsFormState =
  | { status: "idle" }
  | { status: "error"; message?: string; fields?: Record<string, string>; values?: Record<string, string> }
  | { status: "saved"; missing: string[] };

export async function saveRequirementsAction(
  _prev: RequirementsFormState,
  formData: FormData,
): Promise<RequirementsFormState> {
  const { user } = await requireOnboardedUser("/app");
  const taskId = field(formData, "taskId");
  if (!uuid.safeParse(taskId).success) return { status: "error", message: "We couldn't find that task." };

  // Only fields actually rendered in the form are considered submitted.
  const submitted = new Set(REQUIREMENT_FIELDS.filter((k) => formData.has(k)));
  const raw = Object.fromEntries([...submitted].map((k) => [k, field(formData, k)]));
  const parsed = requirementsInputSchema.safeParse(raw);
  if (!parsed.success) return { status: "error", fields: fieldErrors(parsed.error), values: raw };

  const result = await saveRequirements({
    userId: user.id,
    taskId,
    next: fromForm(parsed.data, submitted),
    actor: "user",
    source: "form",
  });
  if (!result.ok) return { status: "error", message: result.message, values: raw };
  revalidatePath("/app", "layout");
  refresh();
  return { status: "saved", missing: result.missing };
}
