"use client";

import { Send } from "lucide-react";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { MAX_SHORTLIST } from "@/domain/quotes/quotes";
import { shortlistAction, type QuoteFormState } from "@/server/quotes/actions";

const idle: QuoteFormState = { status: "idle" };

/**
 * Pick providers to ask for a quote. Submitting doesn't send anything: it
 * creates an approval request that shows exactly what will be shared.
 */
export function ShortlistForm({
  taskId,
  candidates,
  hasBudget,
  max = MAX_SHORTLIST,
  alreadyAsked = 0,
}: {
  taskId: string;
  candidates: { id: string; name: string; note?: string }[];
  hasBudget: boolean;
  max?: number;
  alreadyAsked?: number;
}) {
  const [state, action] = useActionState(shortlistAction, idle);
  const [picked, setPicked] = useState<string[]>(() => candidates.slice(0, Math.min(3, max, candidates.length)).map((c) => c.id));
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= max ? p : [...p, id]));

  return (
    <form action={action} className="mt-2 space-y-3 rounded-xl bg-paper p-4 ring-1 ring-line" aria-label="Pick providers to ask">
      <input type="hidden" name="taskId" value={taskId} />
      <p className="text-sm font-medium text-ink">Which providers should SwaDe ask for a quote?</p>
      <ul className="space-y-1.5">
        {candidates.map((c) => (
          <li key={c.id}>
            <label className="flex items-start gap-2 text-sm text-ink">
              <input
                type="checkbox"
                name="providerIds"
                value={c.id}
                checked={picked.includes(c.id)}
                onChange={() => toggle(c.id)}
                disabled={!picked.includes(c.id) && picked.length >= max}
                className="mt-0.5 size-4 accent-[var(--accent)]"
              />
              <span>
                {c.name}
                {c.note ? <span className="block text-xs text-ink-subtle">{c.note}</span> : null}
              </span>
            </label>
          </li>
        ))}
      </ul>
      {hasBudget ? (
        <label className="flex items-start gap-2 text-sm text-ink">
          <input type="checkbox" name="includeBudget" value="yes" className="mt-0.5 size-4 accent-[var(--accent)]" />
          <span>
            Share my budget with them
            <span className="block text-xs text-ink-subtle">Off by default, so quotes aren&apos;t anchored to it.</span>
          </span>
        </label>
      ) : null}
      <p className="text-xs text-ink-subtle">
        Up to {max}. Next, you&apos;ll see exactly what they receive and approve it. Nothing is sent before that.
      </p>
      {alreadyAsked > 0 ? (
        <p className="text-xs text-ink-subtle" data-testid="already-asked-note">
          {alreadyAsked} provider{alreadyAsked === 1 ? " you've" : "s you've"} already asked {alreadyAsked === 1 ? "isn't" : "aren't"}{" "}
          listed again.
        </p>
      ) : null}
      <Submit count={picked.length} />
      {state.status === "error" ? (
        <p role="alert" className="text-sm text-danger">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

function Submit({ count }: { count: number }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending || count === 0}
      className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
    >
      <Send className="size-3.5" aria-hidden />
      {pending ? "Preparing…" : `Review request to ${count} provider${count === 1 ? "" : "s"}`}
    </button>
  );
}
