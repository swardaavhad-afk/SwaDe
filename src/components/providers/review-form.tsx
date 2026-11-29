"use client";

import { useActionState } from "react";
import { FormAlert, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { markProfileReviewedAction, type ListingFormState } from "@/server/providers/actions";

const idle: ListingFormState = { status: "idle" };

/** Staff confirm they've checked a provider's newly added services or areas (recorded in the history). */
export function ReviewForm({ providerId }: { providerId: string }) {
  const [state, action] = useActionState(markProfileReviewedAction, idle);
  if (state.status === "done") return <FormAlert tone="accent">Marked as reviewed.</FormAlert>;
  return (
    <form action={action} className="space-y-2" aria-label="Mark reviewed">
      <input type="hidden" name="providerId" value={providerId} />
      {state.status === "error" ? <FormAlert>{state.message}</FormAlert> : null}
      <TextField label="What you checked" name="note" required placeholder="e.g. Called the owner; they do AC servicing too." />
      <SubmitButton size="sm" pendingLabel="Saving…">
        Mark as reviewed
      </SubmitButton>
    </form>
  );
}
