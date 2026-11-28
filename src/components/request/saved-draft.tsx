"use client";

import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { clearDraft, parseDraft, readDraftRaw, subscribeDraft } from "@/lib/request-draft";

/** Shows the request a visitor typed before signing in (kept in this tab only). */
export function SavedDraft() {
  const raw = useSyncExternalStore(subscribeDraft, readDraftRaw, () => null);
  const draft = parseDraft(raw);
  if (!draft) return null;
  return (
    <section aria-labelledby="saved-request" className="rounded-[1.5rem] bg-surface p-6 ring-1 ring-line sm:p-8">
      <h2 id="saved-request" className="text-sm font-medium text-ink-subtle">
        The request you started with
      </h2>
      <p className="mt-3 font-display text-2xl leading-snug text-ink">&ldquo;{draft.text}&rdquo;</p>
      <p className="mt-4 text-sm leading-relaxed text-ink-muted">
        It&apos;s saved in this browser tab. Turning it into a tracked task is the next part of SwaDe we&apos;re
        building, and it will pick up from here.
      </p>
      <Button variant="ghost" size="sm" className="mt-3 -ml-3" onClick={() => clearDraft()}>
        Discard it
      </Button>
    </section>
  );
}
