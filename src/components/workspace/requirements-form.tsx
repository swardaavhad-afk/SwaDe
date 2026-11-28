"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { FormAlert, SelectField, TextField } from "@/components/ui/field";
import type { RequestField } from "@/domain/catalog/request-fields";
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

export interface ServiceOption {
  id: string;
  label: string;
  fields: RequestField[];
}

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
  services = [],
  service = null,
  details = {},
}: {
  taskId: string;
  fields: RequirementKey[];
  required: RequirementKey[];
  values: Partial<Record<RequirementKey, string | number | null>>;
  submitLabel: string;
  /** Catalog services (from the database) the user can choose from. */
  services?: ServiceOption[];
  service?: string | null;
  details?: Record<string, string | number>;
}) {
  const [state, action] = useActionState(saveRequirementsAction, idle);
  const err = state.status === "error" ? state : null;
  const value = (k: RequirementKey) => err?.values?.[k] ?? (values[k] === null || values[k] === undefined ? "" : String(values[k]));
  const [selected, setSelected] = useState<string>(() => err?.values?.service ?? service ?? "");
  const selectedService = services.find((s) => s.id === selected);
  // React resets a form after its action finishes, which puts this controlled
  // select back on its first option in the DOM while state keeps the real
  // choice. Re-sync it, or the next submit would silently send another service.
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const el = formRef.current?.elements.namedItem("service");
    if (el instanceof HTMLSelectElement && el.value !== selected) el.value = selected;
  }, [state, selected]);
  const detailValue = (key: string) => err?.values?.[`detail_${key}`] ?? (details[key] === undefined ? "" : String(details[key]));

  return (
    <form ref={formRef} action={action} className="space-y-4" noValidate>
      <input type="hidden" name="taskId" value={taskId} />
      {err?.message ? <FormAlert>{err.message}</FormAlert> : null}
      {state.status === "saved" && state.missing.length > 0 ? (
        <FormAlert tone="accent">Saved. A few details are still needed before SwaDe can plan this task.</FormAlert>
      ) : null}
      {services.length > 0 ? (
        <SelectField
          label="Service"
          name="service"
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          error={err?.fields?.service}
          hint="Change it if SwaDe picked the wrong service."
        >
          {!selected ? <option value="">Choose a service</option> : null}
          {services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </SelectField>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        {selectedService?.fields.map((f) =>
          f.type === "select" ? (
            <SelectField key={`${selected}:${f.key}`} label={f.label} name={`detail_${f.key}`} defaultValue={detailValue(f.key)} error={err?.fields?.[`detail_${f.key}`]}>
              <option value="">Not specified</option>
              {f.options.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </SelectField>
          ) : (
            <TextField
              key={`${selected}:${f.key}:${state.status}`}
              label={f.label}
              name={`detail_${f.key}`}
              optional
              inputMode={f.type === "number" ? "numeric" : undefined}
              defaultValue={detailValue(f.key)}
              error={err?.fields?.[`detail_${f.key}`]}
            />
          ),
        )}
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
