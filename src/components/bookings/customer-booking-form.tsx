"use client";

import { ShieldAlert } from "lucide-react";
import { useActionState, useState } from "react";
import { FormAlert, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { customerBookingAction, type BookingFormState } from "@/server/bookings/actions";

const idle: BookingFormState = { status: "idle" };

/**
 * The customer's booking decisions. Cancelling, accepting a new time and
 * confirming completion are consequential, so each needs an explicit tick
 * (recorded as an approval on the server where the risk table says so).
 */
export function CustomerBookingForm({ bookingId, mode }: { bookingId: string; mode: "cancel" | "proposal" | "complete" }) {
  const [state, action] = useActionState(customerBookingAction, idle);
  const [confirmed, setConfirmed] = useState(false);
  const [open, setOpen] = useState(mode === "proposal");
  const err = state.status === "error" ? state.message : null;

  if (mode === "proposal") {
    return (
      <form action={action} className="mt-2 space-y-2" aria-label="Answer the new time">
        <input type="hidden" name="bookingId" value={bookingId} />
        {err ? <FormAlert>{err}</FormAlert> : null}
        <Tick checked={confirmed} onChange={setConfirmed} label="I accept the new time." />
        <div className="flex flex-wrap gap-2">
          <SubmitButton size="sm" name="op" value="accept_time" disabled={!confirmed} pendingLabel="Saving…">
            Accept new time
          </SubmitButton>
          <SubmitButton size="sm" variant="secondary" name="op" value="keep_time" pendingLabel="Saving…">
            Keep the original time
          </SubmitButton>
        </div>
      </form>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          mode === "complete"
            ? "inline-flex items-center rounded-full bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90"
            : "text-sm font-medium text-danger hover:underline"
        }
      >
        {mode === "complete" ? "The work is done" : "Cancel booking"}
      </button>
    );
  }

  return (
    <form
      action={action}
      className="space-y-2 rounded-lg bg-surface p-3 ring-1 ring-line"
      aria-label={mode === "complete" ? "Confirm the work is done" : "Cancel the booking"}
    >
      <input type="hidden" name="bookingId" value={bookingId} />
      <input type="hidden" name="op" value={mode} />
      {err ? <FormAlert>{err}</FormAlert> : null}
      {mode === "cancel" ? (
        <>
          <p className="text-sm text-ink">Cancelling is free. The provider will be told.</p>
          <TextField label="Reason" name="reason" optional maxLength={300} />
          <Tick checked={confirmed} onChange={setConfirmed} label="I want to cancel this booking." />
        </>
      ) : (
        <>
          <p className="text-sm text-ink">Confirm only once the work has been done to your satisfaction. This completes the task.</p>
          <Tick checked={confirmed} onChange={setConfirmed} label="The work is done." />
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <SubmitButton size="sm" disabled={!confirmed} pendingLabel="Saving…">
          {mode === "cancel" ? "Cancel booking" : "Confirm it's done"}
        </SubmitButton>
        <button type="button" onClick={() => setOpen(false)} className="text-sm text-ink-muted hover:text-ink">
          Back
        </button>
      </div>
    </form>
  );
}

function Tick({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex items-start gap-2 text-sm text-ink">
      <input
        type="checkbox"
        name="confirm"
        value="yes"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-4 accent-[var(--accent)]"
      />
      <span>
        <ShieldAlert className="mr-1 inline size-3.5 text-ink-subtle" aria-hidden />
        {label}
      </span>
    </label>
  );
}
