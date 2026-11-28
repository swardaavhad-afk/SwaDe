"use server";

import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { quickRead } from "@/domain/intents/quick-classifier";
import { requestTextSchema } from "@/domain/requests/request-schema";
import type { ExtractedRequirements } from "@/domain/ai/turn-schema";
import { fieldErrors } from "@/domain/auth/schemas";
import { requirementsInputSchema } from "@/domain/plans/requirements-input";
import { decideApproval } from "@/server/approvals/service";
import { refreshDiscovery } from "@/server/plans/service";
import { requireOnboardedUser } from "@/server/auth/dal";
import { validateCategoryDetails } from "@/domain/catalog/request-fields";
import { getCategory } from "@/server/catalog/service";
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

  // Optional service choice + category-specific fields, validated against the DB catalog.
  let category: { id: string; details: Record<string, string | number> } | undefined;
  const serviceId = field(formData, "service");
  if (serviceId) {
    const cat = await getCategory(serviceId);
    if (!cat) return { status: "error", fields: { service: "Choose a service from the list." }, values: raw };
    const detailInput = Object.fromEntries(
      cat.fields.map((f) => [`detail_${f.key}`, field(formData, `detail_${f.key}`)]),
    );
    const details = validateCategoryDetails(cat.fields, detailInput);
    if (!details.ok) return { status: "error", fields: details.errors, values: { ...raw, ...detailInput, service: serviceId } };
    category = { id: cat.id, details: details.values };
  }

  const result = await saveRequirements({
    userId: user.id,
    taskId,
    next: fromForm(parsed.data, submitted),
    actor: "user",
    source: "form",
    category,
  });
  if (!result.ok) return { status: "error", message: result.message, values: raw };
  revalidatePath("/app", "layout");
  refresh();
  return { status: "saved", missing: result.missing };
}

export type ApprovalFormState = { status: "idle" } | { status: "error"; message: string } | { status: "done" };

/**
 * Approve or decline an approval request. Approval is only ever recorded from
 * this explicit action, never inferred from chat. High-risk approvals also
 * need an explicit "I understand" confirmation, checked on the server.
 */
export async function decideApprovalAction(_prev: ApprovalFormState, formData: FormData): Promise<ApprovalFormState> {
  const { user } = await requireOnboardedUser("/app");
  const approvalId = field(formData, "approvalId");
  if (!uuid.safeParse(approvalId).success) return { status: "error", message: "We couldn't find that approval request." };
  const decision = field(formData, "decision");
  if (decision !== "approve" && decision !== "decline") return { status: "error", message: "Choose approve or decline." };
  if (decision === "approve" && field(formData, "risk") === "high" && field(formData, "confirm") !== "yes") {
    return { status: "error", message: "Please tick the box to confirm you understand what you're approving." };
  }
  const result = await decideApproval(user.id, approvalId, decision);
  revalidatePath("/app", "layout");
  refresh();
  if (!result.ok) return { status: "error", message: result.message };
  return { status: "done" };
}

/** Search SwaDe's provider directory again for this task. */
export async function refreshDiscoveryAction(_prev: ApprovalFormState, formData: FormData): Promise<ApprovalFormState> {
  const { user } = await requireOnboardedUser("/app");
  const taskId = field(formData, "taskId");
  if (!uuid.safeParse(taskId).success) return { status: "error", message: "We couldn't find that task." };
  const r = await refreshDiscovery(user.id, taskId);
  revalidatePath("/app", "layout");
  refresh();
  return r.ok ? { status: "done" } : { status: "error", message: r.message ?? "Couldn't search again." };
}
