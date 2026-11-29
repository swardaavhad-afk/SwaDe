"use client";

import { useActionState, useState } from "react";
import { FormAlert } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { pauseListingAction, resumeListingAction, type PortalFormState } from "@/server/providers/portal-actions";

const idle: PortalFormState = { status: "idle" };

/** The provider pauses or resumes their own listing. Pausing needs a ticked confirmation. */
export function OwnListingControls({ mode }: { mode: "pause" | "resume" }) {
  const [pauseState, pause] = useActionState(pauseListingAction, idle);
  const [resumeState, resume] = useActionState(resumeListingAction, idle);
  const [confirmed, setConfirmed] = useState(false);
  const state = mode === "pause" ? pauseState : resumeState;
  return (
    <div className="space-y-2">
      {state.status === "error" ? <FormAlert>{state.message}</FormAlert> : null}
      {state.status === "done" ? <FormAlert tone="accent">{state.message}</FormAlert> : null}
      {mode === "pause" ? (
        <form action={pause} className="space-y-2" aria-label="Pause listing">
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" name="confirm" value="yes" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5 size-4 accent-[var(--accent)]" />
            <span>
              Take my business out of new searches
              <span className="block text-xs text-ink-subtle">You still answer requests and bookings you already have. Resume any time.</span>
            </span>
          </label>
          <SubmitButton size="sm" variant="secondary" disabled={!confirmed} pendingLabel="Pausing…">
            Pause my listing
          </SubmitButton>
        </form>
      ) : (
        <form action={resume} aria-label="Resume listing">
          <SubmitButton size="sm" pendingLabel="Resuming…">
            Resume my listing
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
