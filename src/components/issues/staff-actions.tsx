"use client";

import { useActionState, useState, type ReactNode } from "react";
import { Field, FormAlert, SelectField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { OUTCOME_LABELS, SEVERITIES, type IssueOutcome, type IssueSeverity, type IssueStatus } from "@/domain/issues/issues";
import { staffIssueAction, type IssueFormState } from "@/server/issues/actions";

const idle: IssueFormState = { status: "idle" };
const textareaClass = "w-full rounded-xl bg-surface px-3.5 py-2.5 text-[0.9375rem] text-ink ring-1 ring-line-strong outline-none focus:ring-2 focus:ring-accent";

/** One team operation (op) on an issue. Each submit is a separate audited action on the server. */
function OpForm({ issueId, op, label, children, submit, variant = "primary" }: { issueId: string; op: string; label: string; children?: ReactNode; submit: string; variant?: "primary" | "secondary" }) {
  const [state, action] = useActionState(staffIssueAction, idle);
  return (
    <form action={action} className="space-y-2" aria-label={label}>
      <input type="hidden" name="issueId" value={issueId} />
      <input type="hidden" name="op" value={op} />
      {state.status === "error" ? (
        <FormAlert>{state.message ?? Object.values(state.fields ?? {})[0] ?? "Check the form."}</FormAlert>
      ) : state.status === "done" ? (
        <p className="text-xs text-accent" role="status">
          {state.message}
        </p>
      ) : null}
      {children}
      <SubmitButton size="sm" variant={variant} pendingLabel="Saving…">
        {submit}
      </SubmitButton>
    </form>
  );
}

export function StaffIssueActions({
  issueId,
  status,
  severity,
  assignedTo,
  me,
  isAdmin,
  staff,
  hasProvider,
}: {
  issueId: string;
  status: IssueStatus;
  severity: IssueSeverity;
  assignedTo: string | null;
  me: string;
  isAdmin: boolean;
  staff: { id: string; name: string; role: string }[];
  hasProvider: boolean;
}) {
  const [tab, setTab] = useState<"message" | "note">("message");
  const closed = status === "closed";
  const resolved = status === "resolved";
  if (closed) return <p className="text-sm text-ink-muted">This issue is closed. Its history stays here as the audit record.</p>;
  return (
    <div className="space-y-6">
      {!resolved ? (
        <section className="space-y-3" aria-label="Communicate">
          <div className="flex gap-2 text-sm" role="tablist">
            <button type="button" role="tab" aria-selected={tab === "message"} onClick={() => setTab("message")} className={tab === "message" ? "font-semibold text-ink" : "text-ink-muted"}>
              Message both parties
            </button>
            <span className="text-ink-subtle">·</span>
            <button type="button" role="tab" aria-selected={tab === "note"} onClick={() => setTab("note")} className={tab === "note" ? "font-semibold text-ink" : "text-ink-muted"}>
              Internal note
            </button>
          </div>
          <OpForm key={tab} issueId={issueId} op={tab} label={tab === "message" ? "Message both parties" : "Internal note"} submit={tab === "message" ? "Send to both parties" : "Save note"}>
            <textarea name="body" rows={3} maxLength={2000} aria-label={tab === "message" ? "Message" : "Note"} className={textareaClass} />
            <input type="file" name="evidence" accept="image/jpeg,image/png,image/webp" multiple aria-label="Attach photos" className="text-sm text-ink-muted" />
            <p className="text-xs text-ink-subtle">
              {tab === "message" ? "The customer and the provider both see this, and are notified." : "Only the SwaDe team sees internal notes and their photos."}
            </p>
          </OpForm>
        </section>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2" aria-label="Triage">
        {assignedTo !== me ? <OpForm issueId={issueId} op="assign_me" label="Assign to me" submit="Assign to me" variant="secondary" /> : null}
        <OpForm issueId={issueId} op="assign" label="Assign" submit="Assign" variant="secondary">
          <SelectField label="Owner" name="assigneeId" defaultValue={assignedTo ?? ""}>
            <option value="">Unassigned</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.role})
              </option>
            ))}
          </SelectField>
        </OpForm>
        <OpForm issueId={issueId} op="severity" label="Severity" submit="Set severity" variant="secondary">
          <SelectField label="Severity" name="severity" defaultValue={severity}>
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </SelectField>
        </OpForm>
        <OpForm issueId={issueId} op="status" label="Status" submit={resolved ? "Reopen" : "Set status"} variant="secondary">
          <SelectField label={resolved ? "Reopen as" : "Status"} name="status" defaultValue="under_review">
            <option value="under_review">Reviewing</option>
            {!resolved ? <option value="awaiting_customer">Waiting for the customer</option> : null}
            {!resolved && hasProvider ? <option value="awaiting_provider">Waiting for the provider</option> : null}
          </SelectField>
          {resolved && !isAdmin ? <p className="text-xs text-ink-subtle">Only an admin can reopen.</p> : null}
        </OpForm>
      </section>

      {!resolved && status !== "escalated" ? (
        <OpForm issueId={issueId} op="escalate" label="Escalate" submit="Escalate" variant="secondary">
          <Field label="Why escalate?" hint="Raises severity to at least high and alerts the admins. Internal.">
            {({ id }) => <textarea id={id} name="note" rows={2} maxLength={500} className={textareaClass} />}
          </Field>
        </OpForm>
      ) : null}

      {!resolved ? (
        <OpForm issueId={issueId} op="resolve" label="Resolve" submit="Resolve">
          <SelectField label="Outcome" name="outcome" defaultValue="">
            <option value="">Choose…</option>
            {(Object.keys(OUTCOME_LABELS) as IssueOutcome[]).map((o) => (
              <option key={o} value={o}>
                {OUTCOME_LABELS[o]}
              </option>
            ))}
          </SelectField>
          <Field label="Explanation for both parties" hint="Say what was found and what happens next. Don't promise refunds or charges: SwaDe doesn't handle payments.">
            {({ id }) => <textarea id={id} name="note" rows={3} maxLength={1000} className={textareaClass} />}
          </Field>
          {status === "escalated" && !isAdmin ? <p className="text-xs text-ink-subtle">Escalated issues are resolved by an admin.</p> : null}
        </OpForm>
      ) : (
        <OpForm issueId={issueId} op="close" label="Close" submit="Close the issue" variant="secondary" />
      )}
    </div>
  );
}
