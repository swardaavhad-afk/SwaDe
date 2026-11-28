"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import { cancelTaskAction, type TaskFormState } from "@/server/tasks/actions";

const idle: TaskFormState = { status: "idle" };

/** Two-step cancel: nothing happens until the user confirms. */
export function CancelTask({ taskId }: { taskId: string }) {
  const [confirming, setConfirming] = useState(false);
  const [state, action] = useActionState(cancelTaskAction, idle);

  if (!confirming) {
    return (
      <Button variant="ghost" size="sm" className="-ml-3 text-danger hover:bg-danger-soft" onClick={() => setConfirming(true)}>
        Cancel this task
      </Button>
    );
  }
  return (
    <form action={action} className="space-y-3 rounded-xl bg-danger-soft/60 p-3 ring-1 ring-danger/15">
      <input type="hidden" name="taskId" value={taskId} />
      <p className="text-sm text-ink">Cancel this task? It will be closed and nothing further will happen on it.</p>
      {state.status === "error" ? (
        <p role="alert" className="text-sm text-danger">
          {state.message}
        </p>
      ) : null}
      <div className="flex gap-2">
        <ConfirmButton />
        <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
          Keep it
        </Button>
      </div>
    </form>
  );
}

function ConfirmButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="sm" disabled={pending} className="bg-danger text-white hover:bg-danger/90">
      {pending ? "Cancelling…" : "Yes, cancel task"}
    </Button>
  );
}
