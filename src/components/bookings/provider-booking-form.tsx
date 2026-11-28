"use client";

import { useActionState, useState } from "react";
import { FormAlert, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { providerBookingAction, staffBookingAction, type BookingFormState } from "@/server/bookings/actions";

const idle: BookingFormState = { status: "idle" };

type Op = "confirm" | "decline" | "start" | "done" | "propose" | "cancel";

const LABELS: Record<Op, string> = {
  confirm: "Confirm booking",
  decline: "Decline",
  start: "Mark as started",
  done: "Mark job done",
  propose: "Propose a new time",
  cancel: "Cancel booking",
};

/**
 * One booking operation for the provider (in their inbox) or a SwaDe team
 * member acting for a provider without the app ("staff": must say how they
 * reached the provider). Times are entered in India time.
 */
export function ProviderBookingForm({ bookingId, op, mode, primary = false }: { bookingId: string; op: Op; mode: "provider" | "staff"; primary?: boolean }) {
  const [state, action] = useActionState(mode === "provider" ? providerBookingAction : staffBookingAction, idle);
  const [open, setOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const err = state.status === "error" ? state : null;
  const v = (k: string) => err?.values?.[k] ?? "";

  if (state.status === "done") return <FormAlert tone="accent">{state.message ?? "Saved."}</FormAlert>;
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          primary
            ? "inline-flex items-center rounded-full bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90"
            : op === "cancel" || op === "decline"
              ? "text-sm font-medium text-danger hover:underline"
              : "inline-flex items-center rounded-full bg-surface px-4 py-2 text-sm font-medium text-ink ring-1 ring-line-strong hover:bg-surface-muted"
        }
      >
        {LABELS[op]}
      </button>
    );
  }
  const needsTick = op === "cancel";
  return (
    <form action={action} className="w-full space-y-3 rounded-xl bg-paper p-3 ring-1 ring-line" aria-label={LABELS[op]} noValidate>
      <input type="hidden" name="bookingId" value={bookingId} />
      <input type="hidden" name="op" value={op} />
      {err?.message ? <FormAlert>{err.message}</FormAlert> : null}
      {op === "confirm" ? (
        <TextField
          label="Visit date and time (India time)"
          name="scheduledFor"
          type="datetime-local"
          required
          defaultValue={v("scheduledFor")}
          error={err?.fields?.scheduledFor}
        />
      ) : null}
      {op === "propose" ? (
        <TextField
          label="New date and time (India time)"
          name="proposedFor"
          type="datetime-local"
          required
          defaultValue={v("proposedFor")}
          error={err?.fields?.proposedFor}
        />
      ) : null}
      {op === "confirm" || op === "propose" ? (
        <TextField label="Note for the customer" name="note" optional maxLength={300} defaultValue={v("note")} error={err?.fields?.note} />
      ) : null}
      {op === "decline" || op === "cancel" ? <TextField label="Reason" name="reason" optional maxLength={300} /> : null}
      {op === "done" ? (
        <TextField
          label="Final price (₹)"
          name="finalAmount"
          inputMode="decimal"
          optional
          hint="What you'll charge the customer. They pay you directly."
          error={err?.fields?.finalAmount}
        />
      ) : null}
      {op === "confirm" ? (
        <p className="text-xs text-ink-subtle">After you confirm, you&apos;ll see the customer&apos;s name, phone number and address.</p>
      ) : null}
      {mode === "staff" ? (
        <TextField label="How you reached the provider" name="sourceNote" required placeholder="e.g. Phone call with the owner, 10:15" />
      ) : null}
      {needsTick ? (
        <label className="flex items-start gap-2 text-sm text-ink">
          <input
            type="checkbox"
            name="confirm"
            value="yes"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="mt-0.5 size-4 accent-[var(--accent)]"
          />
          I want to cancel this booking. The customer will be told.
        </label>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <SubmitButton size="sm" disabled={needsTick && !confirmed} pendingLabel="Saving…">
          {LABELS[op]}
        </SubmitButton>
        <button type="button" onClick={() => setOpen(false)} className="text-sm text-ink-muted hover:text-ink">
          Back
        </button>
      </div>
    </form>
  );
}
