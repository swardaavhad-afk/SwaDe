"use client";

import Link from "next/link";
import { Button, buttonClasses } from "@/components/ui/button";

/** Root error boundary. Never shows internal error details to the user. */
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" className="flex flex-1 flex-col items-center justify-center px-4 py-24 text-center">
      <h1 className="font-display text-5xl text-ink">Something went wrong.</h1>
      <p className="mt-4 max-w-md text-lg text-ink-muted">
        This page didn&apos;t load properly. Nothing you entered has been lost. Please try again.
      </p>
      <div className="mt-8 flex gap-3">
        <Button onClick={() => reset()}>Try again</Button>
        <Link href="/" className={buttonClasses("secondary")}>
          Go home
        </Link>
      </div>
    </main>
  );
}
