"use client";

import { RefreshCw } from "lucide-react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { refreshDiscoveryAction, type ApprovalFormState } from "@/server/tasks/actions";

const idle: ApprovalFormState = { status: "idle" };

export function SearchAgain({ taskId }: { taskId: string }) {
  const [state, action] = useActionState(refreshDiscoveryAction, idle);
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
      className="inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline disabled:opacity-60"
    >
      <RefreshCw className={`size-3.5 ${pending ? "animate-spin" : ""}`} aria-hidden />
      {pending ? "Searching…" : "Search again"}
    </button>
  );
}
