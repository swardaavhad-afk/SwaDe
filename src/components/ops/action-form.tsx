"use client";

import { useActionState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import type { SimpleFormState } from "@/server/catalog/actions";

const idle: SimpleFormState = { status: "idle" };

type Action = (prev: SimpleFormState, fd: FormData) => Promise<SimpleFormState>;

/** Small server-action form with hidden fields, optional inputs, and a submit button. */
export function ActionForm({
  action,
  hidden,
  label,
  children,
  variant = "secondary",
  className,
}: {
  action: Action;
  hidden: Record<string, string>;
  label: string;
  children?: ReactNode;
  variant?: "primary" | "secondary" | "ghost";
  className?: string;
}) {
  const [state, run] = useActionState(action, idle);
  return (
    <form action={run} className={className}>
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <div className="flex flex-wrap items-end gap-2">
        {children}
        <Submit variant={variant}>{label}</Submit>
      </div>
      {state.status === "error" ? (
        <p role="alert" className="mt-1 text-xs text-danger">
          {state.message}
        </p>
      ) : state.status === "done" && state.message ? (
        <p role="status" className="mt-1 text-xs text-accent-ink">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

function Submit({ children, variant }: { children: ReactNode; variant: "primary" | "secondary" | "ghost" }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="sm" variant={variant} disabled={pending}>
      {pending ? "Saving…" : children}
    </Button>
  );
}
