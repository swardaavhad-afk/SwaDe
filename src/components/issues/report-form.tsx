"use client";

import { ShieldAlert } from "lucide-react";
import { useActionState, useState } from "react";
import { Field, FormAlert, SelectField, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { CATEGORY_LABELS, LIMITS, type IssueCategory } from "@/domain/issues/issues";
import { reportIssueAction, type IssueFormState } from "@/server/issues/actions";

const idle: IssueFormState = { status: "idle" };

/** Report a problem with a task or booking. Photos are optional; the reporter chooses whether the other party sees them. */
export function ReportForm({
  as,
  taskId,
  bookingId,
  categories,
  otherParty,
}: {
  as: "customer" | "provider";
  taskId: string | null;
  bookingId: string | null;
  categories: IssueCategory[];
  otherParty: string | null;
}) {
  const [state, action] = useActionState(reportIssueAction, idle);
  const err = state.status === "error" ? state : null;
  const v = (k: string) => err?.values?.[k] ?? "";
  const [category, setCategory] = useState(v("category"));
  return (
    <form action={action} className="space-y-4" noValidate aria-label="Report a problem">
      <input type="hidden" name="as" value={as} />
      {taskId ? <input type="hidden" name="taskId" value={taskId} /> : null}
      {bookingId ? <input type="hidden" name="bookingId" value={bookingId} /> : null}
      {err?.message ? <FormAlert>{err.message}</FormAlert> : null}
      <SelectField label="What went wrong?" name="category" value={category} onChange={(e) => setCategory(e.target.value)} error={err?.fields?.category}>
        <option value="">Choose…</option>
        {categories.map((c) => (
          <option key={c} value={c}>
            {CATEGORY_LABELS[c]}
          </option>
        ))}
      </SelectField>
      {category === "safety" ? (
        <div role="alert" className="flex gap-2 rounded-xl bg-danger-soft p-3 text-sm text-danger ring-1 ring-danger/15">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            If anyone is in immediate danger, call <strong>112</strong> now. SwaDe&apos;s team will treat this report as urgent, but we can&apos;t
            send help.
          </span>
        </div>
      ) : null}
      <TextField label="Short title" name="summary" required maxLength={140} placeholder="e.g. Tap still leaking after the visit" defaultValue={v("summary")} error={err?.fields?.summary} />
      <Field label="What happened?" error={err?.fields?.description} hint="Dates, times and what was agreed help the team. Don't include phone numbers or ID numbers: they're removed.">
        {({ id, describedBy, invalid }) => (
          <textarea
            id={id}
            name="description"
            rows={5}
            maxLength={2000}
            required
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            defaultValue={v("description")}
            className="w-full rounded-xl bg-surface px-3.5 py-2.5 text-[0.9375rem] text-ink ring-1 ring-line-strong outline-none focus:ring-2 focus:ring-accent"
          />
        )}
      </Field>
      <Field label="Photos" optional hint={`Up to ${LIMITS.filesPerSubmission} photos (JPEG, PNG or WebP), 3 MB each.`}>
        {({ id, describedBy }) => (
          <input id={id} type="file" name="evidence" accept="image/jpeg,image/png,image/webp" multiple aria-describedby={describedBy} className="block w-full text-sm text-ink-muted" />
        )}
      </Field>
      {otherParty ? (
        <label className="flex items-start gap-2 text-sm text-ink">
          <input type="checkbox" name="shareEvidence" value="yes" defaultChecked className="mt-0.5 size-4 accent-[var(--accent)]" />
          <span>
            Let {otherParty} see the photos
            <span className="block text-xs text-ink-subtle">Untick to show them to the SwaDe team only.</span>
          </span>
        </label>
      ) : null}
      <input type="hidden" name="shareEvidence" value="no" />
      <p className="text-xs text-ink-subtle">
        {otherParty ? `${otherParty} and the SwaDe team will see your report. ` : "The SwaDe team will see your report. "}
        SwaDe helps both sides reach a fair outcome. It doesn&apos;t handle payments, so it can&apos;t issue refunds or charges.
      </p>
      <SubmitButton pendingLabel="Sending…">Send report</SubmitButton>
    </form>
  );
}
