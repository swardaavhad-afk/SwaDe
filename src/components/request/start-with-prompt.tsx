"use client";

import { useRouter } from "next/navigation";
import { useTransition, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { saveDraft, type RequestDraft } from "@/lib/request-draft";

/** A button that starts the request flow with a prepared prompt. */
export function StartWithPrompt({
  prompt,
  source = "example",
  className,
  children,
  ariaLabel,
}: {
  prompt: string;
  source?: RequestDraft["source"];
  className?: string;
  children: ReactNode;
  ariaLabel?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-busy={pending || undefined}
      disabled={pending}
      className={cn(className, pending && "opacity-70")}
      onClick={() => {
        saveDraft(prompt, source);
        startTransition(() => router.push("/start"));
      }}
    >
      {children}
    </button>
  );
}
