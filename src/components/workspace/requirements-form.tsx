"use client";

import { useActionState } from "react";
import { FormAlert, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { saveRequirementsAction, type RequirementsFormState } from "@/server/tasks/actions";

export type RequirementKey = "location" | "timing" | "scope" | "pickup_address" | "drop_address" | "budget_inr" | "quantity";

const FIELDS: Record<RequirementKey, { label: string; placeholder: string; hint?: string; inputMode?: "numeric" | "text" }> = {
  location: { label: "Area and city", placeholder: "e.g. Kothrud, Pune" },
  timing: { label: "When", placeholder: "e.g. Saturday morning" },
  scope: { label: "What needs doing", placeholder: "e.g. 2BHK, walls only, about 1,100 sq ft" },
  pickup_address: { label: "Pickup from", placeholder: "e.g. Service centre, FC Road, Pune" },
  drop_address: { label: "Deliver to", placeholder: "e.g. My office, Baner, Pune" },
  budget_inr: { label: "Budget (₹)", placeholder: "e.g. 15000", inputMode: "numeric" },
  quantity: { label: "How many quotes?", placeholder: "e.g. 3", inputMode: "numeric" },
};

const idle: RequirementsFormState = { status: "idle" };

/**
 * Short form for the details a task still needs. Server-validated; values
 * are saved on the task and, once complete, SwaDe builds the plan.
 * Contact details are deliberately not asked for here.
 */
export function RequirementsForm({
  taskId,
  fields,
  required,
  values,
  submitLabel,
}: {
  taskId: string;
  fields: RequirementKey[];
  required: RequirementKey[];
  values: Partial<Record<RequirementKey, string | number | null>>;
  submitLabel: string;
}) {
  const [state, action] = useActionState(saveRequirementsAction, idle);
  const err = state.status === "error" ? state : null;
  const value = (k: RequirementKey) => err?.values?.[k] ?? (values[k] === null || values[k] === undefined ? "" : String(values[k]));

  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="taskId" value={taskId} />
      {err?.message ? <FormAlert>{err.message}</FormAlert> : null}
      {state.status === "saved" && state.missing.length > 0 ? (
        <FormAlert tone="accent">Saved. A few details are still needed before SwaDe can plan this task.</FormAlert>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map((k) => (
          <TextField
            key={`${k}:${state.status}`}
            className={k === "scope" || k === "pickup_address" || k === "drop_address" ? "sm:col-span-2" : undefined}
            label={FIELDS[k].label}
            name={k}
            optional={!required.includes(k)}
            placeholder={FIELDS[k].placeholder}
            inputMode={FIELDS[k].inputMode}
            defaultValue={value(k)}
            error={err?.fields?.[k]}
            autoComplete="off"
          />
        ))}
      </div>
      <p className="text-xs text-ink-subtle">Please don&apos;t add phone numbers here. SwaDe asks before sharing any details.</p>
      <SubmitButton pendingLabel="Saving…">{submitLabel}</SubmitButton>
    </form>
  );
}
