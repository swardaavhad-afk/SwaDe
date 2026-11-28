"use client";

import { CalendarCheck, Lock } from "lucide-react";
import { useActionState, useState } from "react";
import { FormAlert, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { chooseQuoteAction, type BookingFormState } from "@/server/bookings/actions";

const idle: BookingFormState = { status: "idle" };

/**
 * Choose a quote. Submitting doesn't book anything: it creates a high-risk
 * approval that shows exactly what will happen. Contact details entered here
 * reach the provider only after they confirm the booking.
 */
export function ChooseQuote({ taskId, quotationId, providerName, defaultPhone }: { taskId: string; quotationId: string; providerName: string; defaultPhone: string }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(chooseQuoteAction, idle);
  const err = state.status === "error" ? state : null;
  const v = (k: string, d = "") => err?.values?.[k] ?? d;
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90"
      >
        <CalendarCheck className="size-3.5" aria-hidden />
        Choose this quote
      </button>
    );
  }
  return (
    <form action={action} className="mt-3 space-y-3 rounded-xl bg-surface p-3 ring-1 ring-line" aria-label={`Book ${providerName}`} noValidate>
      <input type="hidden" name="taskId" value={taskId} />
      <input type="hidden" name="quotationId" value={quotationId} />
      {err?.message ? <FormAlert>{err.message}</FormAlert> : null}
      <p className="text-sm font-medium text-ink">Book {providerName}</p>
      <TextField
        label="Your mobile number"
        name="phone"
        inputMode="tel"
        autoComplete="tel"
        required
        defaultValue={v("phone", defaultPhone)}
        error={err?.fields?.phone}
      />
      <TextField
        label="Address where the work is needed"
        name="address"
        autoComplete="street-address"
        required
        placeholder="Flat / house, building, street, landmark"
        defaultValue={v("address")}
        error={err?.fields?.address}
      />
      <TextField
        label="Preferred time"
        name="preferredTime"
        optional
        placeholder="e.g. Tomorrow morning"
        defaultValue={v("preferredTime")}
        error={err?.fields?.preferredTime}
      />
      <p className="flex items-start gap-1.5 text-xs leading-relaxed text-ink-subtle">
        <Lock className="mt-0.5 size-3 shrink-0" aria-hidden />
        <span>
          Your name, number and address go to {providerName} only after they confirm the booking. You pay them directly after the work;
          SwaDe doesn&apos;t take payment. Next, you&apos;ll review and approve. Nothing is booked before that.
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        <SubmitButton size="sm" pendingLabel="Preparing…">
          Review booking
        </SubmitButton>
        <button type="button" onClick={() => setOpen(false)} className="text-sm text-ink-muted hover:text-ink">
          Not now
        </button>
      </div>
    </form>
  );
}
