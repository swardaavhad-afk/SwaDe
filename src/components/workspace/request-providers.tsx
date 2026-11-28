"use client";

import { Megaphone } from "lucide-react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { requestProvidersAction, type SimpleFormState } from "@/server/catalog/actions";

const idle: SimpleFormState = { status: "idle" };

/**
 * Genuine coverage-gap workflow: the request is recorded for the SwaDe team,
 * who recruit providers (with consent). No results are fabricated.
 */
export function RequestProviders({ taskId, requested }: { taskId: string; requested: boolean }) {
  const [state, action] = useActionState(requestProvidersAction, idle);
  if (requested || state.status === "done") {
    return (
      <p role="status" className="mt-2 flex items-center gap-1.5 text-sm text-accent-ink">
        <Megaphone className="size-3.5" aria-hidden /> You&apos;ve asked SwaDe to find providers for this. Check back with &ldquo;Search again&rdquo;.
      </p>
    );
  }
  return (
    <form action={action} className="mt-2">
      <input type="hidden" name="taskId" value={taskId} />
      <Submit />
      {state.status === "error" ? (
        <p role="alert" className="mt-1 text-xs text-danger">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1.5 text-sm font-medium text-accent-ink ring-1 ring-accent/15 hover:bg-accent-soft/70 disabled:opacity-60"
    >
      <Megaphone className="size-3.5" aria-hidden />
      {pending ? "Sending…" : "Ask SwaDe to find providers"}
    </button>
  );
}
