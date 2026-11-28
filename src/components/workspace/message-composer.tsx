"use client";

import { ArrowUp, CircleAlert } from "lucide-react";
import { useActionState, useRef, type KeyboardEvent } from "react";
import { useFormStatus } from "react-dom";
import { addMessageAction, type TaskFormState } from "@/server/tasks/actions";

const idle: TaskFormState = { status: "idle" };

/** Add details to an open task. Messages are saved on the task. */
export function MessageComposer({ taskId }: { taskId: string }) {
  const [state, action] = useActionState(addMessageAction, idle);
  const formRef = useRef<HTMLFormElement>(null);
  const value = state.status === "error" ? (state.value ?? "") : "";

  return (
    <div>
      <form
        ref={formRef}
        action={action}
        aria-label="Add details to this task"
        className="relative rounded-[1.25rem] bg-surface ring-1 ring-line-strong focus-within:ring-2 focus-within:ring-accent/60"
      >
        <input type="hidden" name="taskId" value={taskId} />
        <label htmlFor="task-message" className="sr-only">
          Add details
        </label>
        <textarea
          key={`${state.status}:${value}`}
          id="task-message"
          name="content"
          rows={1}
          required
          maxLength={2000}
          defaultValue={value}
          placeholder="Add details: your area, timing, photos to come, anything else…"
          aria-invalid={state.status === "error" || undefined}
          onKeyDown={(e: KeyboardEvent<HTMLTextAreaElement>) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              formRef.current?.requestSubmit();
            }
          }}
          className="block max-h-48 min-h-[3.25rem] w-full resize-none rounded-[1.25rem] bg-transparent py-3.5 pr-14 pl-4 text-[0.9375rem] leading-relaxed text-ink [field-sizing:content] placeholder:text-ink-subtle focus:outline-none"
        />
        <div className="absolute right-2 bottom-2">
          <Send />
        </div>
      </form>
      {state.status === "error" ? (
        <p role="alert" className="mt-2 flex items-center gap-1.5 pl-1 text-sm text-danger">
          <CircleAlert className="size-4" aria-hidden /> {state.message}
        </p>
      ) : null}
    </div>
  );
}

function Send() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-label="Add to task"
      className="inline-flex size-9 items-center justify-center rounded-full bg-accent text-white hover:bg-accent-hover disabled:opacity-60"
    >
      {pending ? (
        <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
      ) : (
        <ArrowUp className="size-4" aria-hidden />
      )}
    </button>
  );
}
