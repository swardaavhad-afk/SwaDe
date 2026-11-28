"use client";

import { UserPlus } from "lucide-react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { askMoreProvidersAction, type QuoteFormState } from "@/server/quotes/actions";

const idle: QuoteFormState = { status: "idle" };

/**
 * Start another round of quote requests. Nothing is sent by this button: it
 * searches again, then the customer picks providers and approves as before.
 */
export function AskMoreProviders({ taskId, remaining }: { taskId: string; remaining: number }) {
  const [state, action] = useActionState(askMoreProvidersAction, idle);
  return (
    <form action={action} className="mt-3 rounded-xl bg-paper p-4 ring-1 ring-line" aria-label="Ask more providers">
      <input type="hidden" name="taskId" value={taskId} />
      <p className="text-sm text-ink-muted">
        Want more options? SwaDe can search again and you pick who else to ask. Providers you&apos;ve already asked won&apos;t be
        offered again, and nothing is sent without your approval.
      </p>
      <Submit />
      <p className="mt-2 text-xs text-ink-subtle">
        You can ask {remaining} more provider{remaining === 1 ? "" : "s"} for this task.
      </p>
      {state.status === "error" ? (
        <p role="alert" className="mt-1 text-sm text-danger">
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
      className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
    >
      <UserPlus className="size-3.5" aria-hidden />
      {pending ? "Searching…" : "Ask more providers"}
    </button>
  );
}
