"use client";

import Link from "next/link";
import { Button, buttonClasses } from "@/components/ui/button";

/** Workspace error boundary: generic message, no internals. */
export default function WorkspaceError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-md px-4 py-24 text-center">
      <h1 className="font-display text-4xl text-ink">Something went wrong.</h1>
      <p className="mt-3 text-ink-muted">This part of your workspace didn&apos;t load. Your tasks are safe.</p>
      <div className="mt-6 flex justify-center gap-3">
        <Button onClick={() => reset()}>Try again</Button>
        <Link href="/app" className={buttonClasses("secondary")}>
          New task
        </Link>
      </div>
    </div>
  );
}
