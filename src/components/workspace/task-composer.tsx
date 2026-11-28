"use client";

import { ArrowUp, CircleAlert, Phone } from "lucide-react";
import { useActionState, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import { EXAMPLE_TASKS } from "@/content/examples";
import { REQUEST_MAX_LENGTH } from "@/domain/requests/request-schema";
import { cn } from "@/lib/cn";
import { parseDraft, readDraftRaw, subscribeDraft } from "@/lib/request-draft";
import { createTaskAction, type TaskFormState } from "@/server/tasks/actions";

const idle: TaskFormState = { status: "idle" };

/** New-task composer. Submits to a server action; works without JS too. */
export function TaskComposer() {
  const [state, action] = useActionState(createTaskAction, idle);
  const raw = useSyncExternalStore(subscribeDraft, readDraftRaw, () => null);
  const draft = parseDraft(raw);
  const [prefill, setPrefill] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const returned = state.status === "error" || state.status === "emergency" ? state.value : undefined;
  const initial = returned ?? prefill ?? draft?.text ?? "";
  // Remount the textarea when the starting text changes (uncontrolled input).
  const fieldKey = `${state.status}:${initial}`;

  return (
    <div>
      {draft && !returned && prefill === null ? (
        <p className="mb-3 text-sm text-ink-muted">
          We kept the request you started with. Review it and press send to save it as a task.
        </p>
      ) : null}

      {state.status === "emergency" ? (
        <div role="alert" className="mb-4 rounded-[1.25rem] bg-danger-soft p-5 ring-1 ring-danger/20">
          <p className="flex items-center gap-2 font-semibold text-danger">
            <Phone className="size-4" aria-hidden /> If anyone is in danger, call 112 now.
          </p>
          <p className="mt-1 text-sm text-ink-muted">
            SwaDe isn&apos;t an emergency service. Fire: 101 · Ambulance: 108 · LPG gas leak: 1906.
          </p>
          <form action={action} className="mt-4">
            <input type="hidden" name="request" value={state.value} />
            <input type="hidden" name="notEmergency" value="yes" />
            <SaveAnywayButton />
          </form>
        </div>
      ) : null}

      <form
        ref={formRef}
        action={action}
        aria-label="Describe a new task"
        className={cn(
          "relative rounded-[1.5rem] bg-surface shadow-[var(--shadow-lift)] ring-1 ring-line focus-within:ring-2 focus-within:ring-accent/60",
          state.status === "error" && "ring-2 ring-danger/50",
        )}
      >
        <label htmlFor="new-task-request" className="sr-only">
          What do you need done?
        </label>
        <textarea
          key={fieldKey}
          id="new-task-request"
          name="request"
          rows={3}
          required
          maxLength={REQUEST_MAX_LENGTH}
          defaultValue={initial}
          placeholder="e.g. Find a plumber to fix a leaking kitchen tap tomorrow morning"
          aria-invalid={state.status === "error" || undefined}
          aria-describedby={state.status === "error" ? "new-task-error" : undefined}
          onKeyDown={(e: KeyboardEvent<HTMLTextAreaElement>) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              formRef.current?.requestSubmit();
            }
          }}
          className="block min-h-[8rem] w-full resize-none rounded-[1.5rem] bg-transparent px-5 pt-4 pb-14 text-[1.0625rem] leading-relaxed text-ink placeholder:text-ink-subtle focus:outline-none"
        />
        <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-3">
          <p className="hidden pl-2 text-xs text-ink-subtle sm:block">Enter to send · Shift + Enter for a new line</p>
          <SendButton />
        </div>
      </form>

      {state.status === "error" ? (
        <p id="new-task-error" role="alert" className="mt-2 flex items-center gap-1.5 pl-2 text-sm text-danger">
          <CircleAlert className="size-4" aria-hidden /> {state.message}
        </p>
      ) : null}

      <ul className="mt-5 flex flex-wrap gap-2" aria-label="Examples">
        {EXAMPLE_TASKS.map((ex) => (
          <li key={ex.id}>
            <button
              type="button"
              onClick={() => setPrefill(ex.prompt)}
              className="inline-flex items-center gap-1.5 rounded-full bg-surface/70 px-3.5 py-1.5 text-sm text-ink-muted ring-1 ring-line transition-colors hover:bg-surface hover:text-ink"
            >
              <ex.icon className="size-3.5 text-accent" aria-hidden />
              {ex.label}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SendButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-label="Save this task"
      className="ml-auto inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
    >
      {pending ? (
        <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
      ) : (
        <ArrowUp className="size-5" aria-hidden />
      )}
    </button>
  );
}

function SaveAnywayButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="secondary" size="sm" disabled={pending}>
      {pending ? "Saving…" : "It's not an emergency, save the task"}
    </Button>
  );
}
