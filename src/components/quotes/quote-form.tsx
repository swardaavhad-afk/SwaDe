"use client";

import { useActionState, useState } from "react";
import { FormAlert, SelectField, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import {
  providerDeclineAction,
  providerQuoteAction,
  staffDeclineAction,
  staffQuoteAction,
  type QuoteFormState,
} from "@/server/quotes/actions";

const idle: QuoteFormState = { status: "idle" };

/**
 * Answer a quote request. "provider": the provider in their inbox.
 * "staff": a SwaDe team member recording what the provider said (must say how).
 * Quotes can't be edited after sending, so the form says so.
 */
export function QuoteForm({ requestId, mode }: { requestId: string; mode: "provider" | "staff" }) {
  const [state, action] = useActionState(mode === "provider" ? providerQuoteAction : staffQuoteAction, idle);
  const [priceType, setPriceType] = useState("fixed");
  const err = state.status === "error" ? state : null;
  const v = (k: string) => err?.values?.[k] ?? "";
  if (state.status === "done") return <FormAlert tone="accent">{state.message ?? "Saved."}</FormAlert>;
  return (
    <form action={action} className="space-y-3" noValidate>
      <input type="hidden" name="requestId" value={requestId} />
      {err?.message ? <FormAlert>{err.message}</FormAlert> : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField
          label="Price"
          name="priceType"
          value={priceType}
          onChange={(e) => setPriceType(e.target.value)}
          error={err?.fields?.priceType}
        >
          <option value="fixed">Fixed price</option>
          <option value="estimate">Estimate (may change)</option>
          <option value="inspection_first">Price after inspection</option>
        </SelectField>
        <TextField
          label="Amount (₹)"
          name="amount"
          inputMode="decimal"
          optional={priceType === "inspection_first"}
          defaultValue={v("amount")}
          error={err?.fields?.amount}
        />
        <TextField
          label="Visit charge (₹)"
          name="visitCharge"
          inputMode="decimal"
          optional
          defaultValue={v("visitCharge")}
          error={err?.fields?.visitCharge}
        />
      </div>
      <TextField label="What the price includes" name="scope" required defaultValue={v("scope")} error={err?.fields?.scope} />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Materials / brands" name="materials" optional defaultValue={v("materials")} error={err?.fields?.materials} />
        <TextField
          label="When you can do it"
          name="timing"
          optional
          placeholder="e.g. Tomorrow 10am, about 2 hours"
          defaultValue={v("timing")}
          error={err?.fields?.timing}
        />
        <TextField label="Not included" name="exclusions" optional defaultValue={v("exclusions")} error={err?.fields?.exclusions} />
        <TextField
          label="Warranty"
          name="warranty"
          optional
          placeholder="e.g. 30 days on labour"
          defaultValue={v("warranty")}
          error={err?.fields?.warranty}
        />
        <TextField
          label="Valid for (days)"
          name="validDays"
          optional
          inputMode="numeric"
          defaultValue={v("validDays")}
          error={err?.fields?.validDays}
        />
        <TextField label="Notes" name="notes" optional defaultValue={v("notes")} error={err?.fields?.notes} />
      </div>
      {mode === "staff" ? (
        <TextField
          label="How you got this quote"
          name="sourceNote"
          required
          placeholder="e.g. Phone call with the owner, 29 Nov, 11am"
          defaultValue={v("sourceNote")}
          error={err?.fields?.sourceNote}
        />
      ) : null}
      <p className="text-xs text-ink-subtle">The customer sees this exactly as entered. It can&apos;t be edited after sending.</p>
      <SubmitButton pendingLabel="Sending…">{mode === "provider" ? "Send quote" : "Record quote"}</SubmitButton>
    </form>
  );
}

export function DeclineForm({ requestId, mode }: { requestId: string; mode: "provider" | "staff" }) {
  const [state, action] = useActionState(mode === "provider" ? providerDeclineAction : staffDeclineAction, idle);
  if (state.status === "done") return <FormAlert tone="accent">{state.message ?? "Saved."}</FormAlert>;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="requestId" value={requestId} />
      <TextField label="Reason" name="reason" optional placeholder="e.g. Fully booked this week" />
      {mode === "staff" ? (
        <TextField label="How you got this answer" name="sourceNote" required placeholder="e.g. Phone call, 29 Nov" />
      ) : null}
      {state.status === "error" ? (
        <p role="alert" className="text-sm text-danger">
          {state.message}
        </p>
      ) : null}
      <SubmitButton variant="secondary" pendingLabel="Saving…">
        {mode === "provider" ? "Decline this request" : "Record decline"}
      </SubmitButton>
    </form>
  );
}
