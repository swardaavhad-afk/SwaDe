"use client";

import { useActionState, useState } from "react";
import { Field, FormAlert } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { partyMessageAction, withdrawIssueAction, type IssueFormState } from "@/server/issues/actions";

const idle: IssueFormState = { status: "idle" };
const textareaClass = "w-full rounded-xl bg-surface px-3.5 py-2.5 text-[0.9375rem] text-ink ring-1 ring-line-strong outline-none focus:ring-2 focus:ring-accent";

/** Reply on an issue (visible to the other party and the SwaDe team), optionally with photos. */
export function PartyReplyForm({ issueId, otherParty }: { issueId: string; otherParty: string }) {
  const [state, action] = useActionState(partyMessageAction, idle);
  const [key, setKey] = useState(0);
  return (
    <form
      key={key}
      action={async (fd) => {
        await action(fd);
        setKey((k) => k + 1); // clear the form after sending
      }}
      className="space-y-3"
      aria-label="Reply"
    >
      <input type="hidden" name="issueId" value={issueId} />
      {state.status === "error" ? <FormAlert>{state.message}</FormAlert> : null}
      <Field label="Add a reply" hint={`${otherParty} and the SwaDe team will see it. Phone numbers and ID numbers are removed.`}>
        {({ id, describedBy }) => <textarea id={id} name="body" rows={3} maxLength={2000} aria-describedby={describedBy} className={textareaClass} />}
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <input type="file" name="evidence" accept="image/jpeg,image/png,image/webp" multiple aria-label="Add photos" className="text-sm text-ink-muted" />
        <label className="flex items-center gap-2 text-xs text-ink-muted">
          <input type="checkbox" name="shareEvidence" value="yes" defaultChecked className="size-4 accent-[var(--accent)]" />
          Photos visible to {otherParty}
        </label>
        <input type="hidden" name="shareEvidence" value="no" />
      </div>
      <SubmitButton size="sm" pendingLabel="Sending…">
        Send
      </SubmitButton>
    </form>
  );
}

/** The reporter withdraws their own report (ticked confirmation). */
export function WithdrawForm({ issueId }: { issueId: string }) {
  const [state, action] = useActionState(withdrawIssueAction, idle);
  const [open, setOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-sm text-ink-muted hover:text-ink hover:underline">
        Withdraw this report
      </button>
    );
  }
  return (
    <form action={action} className="space-y-2 rounded-xl bg-paper p-3 ring-1 ring-line" aria-label="Withdraw the report">
      <input type="hidden" name="issueId" value={issueId} />
      {state.status === "error" ? <FormAlert>{state.message}</FormAlert> : null}
      <Field label="Note" optional>
        {({ id }) => <textarea id={id} name="note" rows={2} maxLength={1000} className={textareaClass} />}
      </Field>
      <label className="flex items-start gap-2 text-sm text-ink">
        <input type="checkbox" name="confirm" value="yes" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5 size-4 accent-[var(--accent)]" />
        The problem is sorted, or I no longer want SwaDe to look into it.
      </label>
      <div className="flex gap-2">
        <SubmitButton size="sm" variant="secondary" disabled={!confirmed} pendingLabel="Saving…">
          Withdraw
        </SubmitButton>
        <button type="button" onClick={() => setOpen(false)} className="text-sm text-ink-muted hover:text-ink">
          Back
        </button>
      </div>
    </form>
  );
}
