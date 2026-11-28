"use client";

import { CircleAlert, Clock, Info, MapPin, Pencil, Phone, RefreshCw, Users, Wallet } from "lucide-react";
import { useMemo, useState, useSyncExternalStore } from "react";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";
import { Button, buttonClasses } from "@/components/ui/button";
import { FIELD_LABELS, INTENT_LABELS } from "@/domain/intents/catalog";
import { quickRead } from "@/domain/intents/quick-classifier";
import { requestTextSchema } from "@/domain/requests/request-schema";
import { clearDraft, parseDraft, readDraftRaw, saveDraft, subscribeDraft } from "@/lib/request-draft";
import { RequestComposer } from "./request-composer";

const CONFIDENCE_COPY = {
  high: "Fairly clear",
  medium: "Probably",
  low: "Not sure yet",
} as const;

const formatInr = (n: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

export function StartFlow({ accountsAvailable }: { accountsAvailable: boolean }) {
  const raw = useSyncExternalStore(subscribeDraft, readDraftRaw, () => undefined);
  const [editing, setEditing] = useState(false);

  // undefined = server render / not hydrated yet.
  const hydrated = raw !== undefined;
  const draft = useMemo(() => (hydrated ? parseDraft(raw) : null), [hydrated, raw]);
  const text = useMemo(() => {
    if (!draft) return null;
    const parsed = requestTextSchema.safeParse(draft.text);
    return parsed.success ? parsed.data : null;
  }, [draft]);
  const read = useMemo(() => (text ? quickRead(text) : null), [text]);

  if (!hydrated) {
    return (
      <div aria-busy="true" className="space-y-3">
        <div className="h-28 animate-pulse rounded-[1.5rem] bg-surface-muted" />
        <div className="h-48 animate-pulse rounded-[1.5rem] bg-surface-muted" />
      </div>
    );
  }

  if (!text || !read || editing) {
    return (
      <div>
        <h1 className="font-display text-4xl leading-tight text-ink sm:text-5xl">
          {editing ? "Edit your request" : "What do you need done?"}
        </h1>
        <p className="mt-3 text-lg text-ink-muted">Describe the outcome you want, in your own words.</p>
        <RequestComposer
          className="mt-8"
          autoFocus
          source="start"
          defaultValue={editing && text ? text : ""}
          showExamples={!editing}
          onSubmitted={(value) => {
            saveDraft(value, "start");
            setEditing(false);
          }}
        />
      </div>
    );
  }

  const detectedChips = [
    read.detected.timing && { icon: Clock, label: read.detected.timing },
    read.detected.location && { icon: MapPin, label: read.detected.location },
    read.detected.budgetInr && { icon: Wallet, label: `Up to ${formatInr(read.detected.budgetInr)}` },
    read.detected.quantity && {
      icon: Users,
      label: `${read.detected.quantity} ${read.intent === "get_quotations" ? "quotations" : "options"}`,
    },
  ].filter(Boolean) as { icon: typeof Clock; label: string }[];

  return (
    <div className="space-y-6">
      {read.emergency ? (
        <div role="alert" className="flex gap-4 rounded-[1.25rem] bg-danger-soft p-5 ring-1 ring-danger/20">
          <Phone className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
          <div>
            <p className="font-semibold text-danger">If anyone is in danger, call 112 now.</p>
            <p className="mt-1 text-sm text-ink-muted">
              SwaDe isn&apos;t an emergency service. Fire: 101 · Ambulance: 108 · LPG gas leak: 1906.
            </p>
          </div>
        </div>
      ) : null}

      <section aria-labelledby="your-request" className="rounded-[1.5rem] bg-surface p-6 ring-1 ring-line sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <h1 id="your-request" className="text-sm font-medium text-ink-subtle">
            Your request
          </h1>
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)} className="-mt-1.5 -mr-2">
            <Pencil className="size-3.5" aria-hidden /> Edit
          </Button>
        </div>
        <p className="mt-3 font-display text-2xl leading-snug text-ink sm:text-3xl">&ldquo;{text}&rdquo;</p>
      </section>

      {read.emergency ? (
        // Emergencies are never treated as a normal task to queue or book.
        <p className="px-1 text-sm leading-relaxed text-ink-muted">
          This sounds urgent, so SwaDe won&apos;t treat it as a regular task. If we&apos;ve misread it and it isn&apos;t an
          emergency, use <span className="font-medium text-ink">Edit</span> to rephrase your request.
        </p>
      ) : (
        <>

      <section aria-labelledby="quick-read" className="rounded-[1.5rem] bg-surface p-6 ring-1 ring-line sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="quick-read" className="text-lg font-semibold text-ink">
            What SwaDe picked up
          </h2>
          <Badge tone="neutral">Quick read</Badge>
        </div>

        {read.intent === "unsupported" ? (
          <p className="mt-4 flex gap-2 text-ink-muted">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
            This isn&apos;t something SwaDe can help with.
          </p>
        ) : (
          <dl className="mt-5 grid gap-5 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium tracking-wide text-ink-subtle uppercase">Looks like</dt>
              <dd className="mt-1 text-ink">
                {INTENT_LABELS[read.intent]}
                <span className="ml-2 text-sm text-ink-subtle">· {CONFIDENCE_COPY[read.confidence]}</span>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium tracking-wide text-ink-subtle uppercase">Service</dt>
              <dd className="mt-1 text-ink">{read.category?.label ?? "Not identified yet"}</dd>
            </div>
            {detectedChips.length > 0 ? (
              <div className="sm:col-span-2">
                <dt className="text-xs font-medium tracking-wide text-ink-subtle uppercase">Details noted</dt>
                <dd className="mt-2 flex flex-wrap gap-2">
                  {detectedChips.map((c) => (
                    <Badge key={c.label} tone="accent" className="py-1 text-sm">
                      <c.icon className="size-3.5" aria-hidden />
                      {c.label}
                    </Badge>
                  ))}
                </dd>
              </div>
            ) : null}
            {read.missing.length > 0 ? (
              <div className="sm:col-span-2">
                <dt className="text-xs font-medium tracking-wide text-ink-subtle uppercase">
                  SwaDe will ask you about
                </dt>
                <dd className="mt-2">
                  <ul className="space-y-1.5">
                    {read.missing.map((f) => (
                      <li key={f} className="flex items-center gap-2 text-ink">
                        <span className="size-1.5 rounded-full bg-amber" aria-hidden />
                        {FIELD_LABELS[f]}
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            ) : null}
          </dl>
        )}

        <p className="mt-6 flex gap-2 border-t border-line pt-4 text-sm text-ink-subtle">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          This is an instant, rule-based read in your browser. No AI has been used, nothing has been sent to anyone,
          and no provider has been contacted.
        </p>
      </section>

      <section aria-labelledby="next-step" className="rounded-[1.5rem] bg-accent-soft p-6 ring-1 ring-accent/10 sm:p-8">
        <h2 id="next-step" className="text-lg font-semibold text-ink">
          Next step
        </h2>
        {accountsAvailable ? (
          <>
            <p className="mt-2 leading-relaxed text-ink-muted">
              Create a free account to keep this request. It stays in this browser tab while you sign up. Nothing is sent
              to any provider without your say-so.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link href="/signup?next=/app" className={buttonClasses("primary")}>
                Create account
              </Link>
              <Link href="/signin?next=/app" className={buttonClasses("secondary")}>
                I have an account
              </Link>
            </div>
          </>
        ) : (
          <>
            <p className="mt-2 leading-relaxed text-ink-muted">
              Sign-ups aren&apos;t open yet. SwaDe is in early development, and accounts, task tracking and execution are
              being built now. Your request is kept in this browser tab only, so it will be ready to continue once
              accounts open.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Button variant="secondary" onClick={() => clearDraft()}>
                <RefreshCw className="size-4" aria-hidden /> Start a different request
              </Button>
            </div>
          </>
        )}
      </section>
        </>
      )}
    </div>
  );
}
