"use client";

import { useActionState } from "react";
import { TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { markContactedAction, type QuoteFormState } from "@/server/quotes/actions";

const idle: QuoteFormState = { status: "idle" };

/** Staff: "I contacted the provider" (they'll reply later). */
export function ContactedForm({ requestId }: { requestId: string }) {
  const [state, action] = useActionState(markContactedAction, idle);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="requestId" value={requestId} />
      <TextField
        label="Contacted: how and when"
        name="note"
        placeholder="e.g. Called owner 29 Nov 11am, will reply by evening"
        className="min-w-64 flex-1"
      />
      <SubmitButton variant="secondary" pendingLabel="Saving…">
        Mark contacted
      </SubmitButton>
      {state.status === "error" ? (
        <p role="alert" className="w-full text-sm text-danger">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
