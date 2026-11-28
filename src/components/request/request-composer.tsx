"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowUp, CircleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useTransition, type KeyboardEvent } from "react";
import { useForm, useWatch } from "react-hook-form";
import { EXAMPLE_TASKS } from "@/content/examples";
import {
  composerSchema,
  REQUEST_MAX_LENGTH,
  type ComposerOutput,
  type ComposerValues,
} from "@/domain/requests/request-schema";
import { cn } from "@/lib/cn";
import { saveDraft, type RequestDraft } from "@/lib/request-draft";

interface RequestComposerProps {
  placeholder?: string;
  defaultValue?: string;
  source?: RequestDraft["source"];
  showExamples?: boolean;
  autoFocus?: boolean;
  /** Where to go after a valid submit. */
  destination?: string;
  /** Optional override, e.g. the /start page handles the draft in place. */
  onSubmitted?: (text: string) => void;
  className?: string;
}

export function RequestComposer({
  placeholder = "Find a reliable AC repair service for tomorrow.",
  defaultValue = "",
  source = "hero",
  showExamples = false,
  autoFocus = false,
  destination = "/start",
  onSubmitted,
  className,
}: RequestComposerProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const fieldId = useId();
  const errorId = `${fieldId}-error`;

  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<ComposerValues, unknown, ComposerOutput>({
    resolver: zodResolver(composerSchema),
    defaultValues: { request: defaultValue },
    mode: "onSubmit",
  });

  const length = useWatch({ control, name: "request" })?.length ?? 0;
  const nearLimit = length > REQUEST_MAX_LENGTH * 0.85;

  function go(text: string, from: RequestDraft["source"]) {
    if (onSubmitted) {
      onSubmitted(text);
      return;
    }
    saveDraft(text, from);
    startTransition(() => router.push(destination));
  }

  const onSubmit = handleSubmit((values) => go(values.request, source));

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter submits; Shift+Enter inserts a newline. Ignore while composing (IME).
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void onSubmit();
    }
  }

  return (
    <div className={className}>
      <form onSubmit={onSubmit} noValidate aria-label="Describe what you need">
        <div
          className={cn(
            "group relative rounded-[1.5rem] bg-surface shadow-[var(--shadow-lift)] ring-1 ring-line transition-shadow",
            "focus-within:ring-2 focus-within:ring-accent/60",
            errors.request && "ring-2 ring-danger/50",
          )}
        >
          <label htmlFor={fieldId} className="sr-only">
            What do you need done?
          </label>
          <textarea
            id={fieldId}
            rows={2}
            autoFocus={autoFocus}
            placeholder={placeholder}
            maxLength={REQUEST_MAX_LENGTH + 50}
            aria-invalid={errors.request ? true : undefined}
            aria-describedby={errors.request ? errorId : undefined}
            onKeyDown={onKeyDown}
            className="block min-h-[6.5rem] w-full resize-none rounded-[1.5rem] bg-transparent px-5 pt-4 pb-14 text-[1.0625rem] leading-relaxed text-ink placeholder:text-ink-subtle focus:outline-none sm:text-lg"
            {...register("request")}
          />
          <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-3">
            <p className="pl-2 text-xs text-ink-subtle">
              {nearLimit ? (
                <span className={cn(length > REQUEST_MAX_LENGTH && "text-danger")}>
                  {length}/{REQUEST_MAX_LENGTH}
                </span>
              ) : (
                <span className="hidden sm:inline">Press Enter to continue · Shift + Enter for a new line</span>
              )}
            </p>
            <button
              type="submit"
              disabled={pending}
              aria-label="Continue with this request"
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
            >
              {pending ? (
                <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
              ) : (
                <ArrowUp className="size-5" aria-hidden />
              )}
            </button>
          </div>
        </div>
        {errors.request ? (
          <p id={errorId} role="alert" className="mt-2 flex items-center gap-1.5 pl-2 text-sm text-danger">
            <CircleAlert className="size-4" aria-hidden />
            {errors.request.message}
          </p>
        ) : null}
      </form>

      {showExamples ? (
        <ul className="mt-5 flex flex-wrap gap-2" aria-label="Example requests">
          {EXAMPLE_TASKS.slice(0, 4).map((ex) => (
            <li key={ex.id}>
              <button
                type="button"
                disabled={pending}
                onClick={() => go(ex.prompt, "example")}
                className="inline-flex items-center gap-1.5 rounded-full bg-surface/70 px-3.5 py-1.5 text-sm text-ink-muted ring-1 ring-line transition-colors hover:bg-surface hover:text-ink"
              >
                <ex.icon className="size-3.5 text-accent" aria-hidden />
                {ex.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
