"use client";

import { Hand, ShieldAlert } from "lucide-react";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import { decideApprovalAction, type ApprovalFormState } from "@/server/tasks/actions";
import { LocalTime } from "./local-time";

const idle: ApprovalFormState = { status: "idle" };

const RISK_COPY = {
  low: "Low impact",
  medium: "SwaDe will contact someone or share details on your behalf",
  high: "This commits you, costs money, or shares sensitive information",
} as const;

export interface ApprovalCardProps {
  id: string;
  summary: string;
  risk: "low" | "medium" | "high";
  amountMinor: number | null;
  expiresAt: string;
  /** The approval's immutable scope, e.g. which providers get which brief. */
  details?: unknown;
}

function scopeOf(details: unknown): { providers: string[]; brief: string | null } {
  const d = details && typeof details === "object" && !Array.isArray(details) ? (details as Record<string, unknown>) : {};
  const providers = Array.isArray(d.providers)
    ? d.providers.map((p) => (p && typeof p === "object" ? String((p as Record<string, unknown>).name ?? "") : "")).filter(Boolean)
    : [];
  return { providers, brief: typeof d.brief === "string" ? d.brief : null };
}

/** A booking approval's scope: who, and exactly which contact details go to them, and when. */
function bookingShareOf(details: unknown): { provider: string; name: string; phone: string; address: string; preferred: string | null } | null {
  const d = details && typeof details === "object" && !Array.isArray(details) ? (details as Record<string, unknown>) : {};
  const share = d.share && typeof d.share === "object" ? (d.share as Record<string, unknown>) : null;
  const provider = d.provider && typeof d.provider === "object" ? (d.provider as Record<string, unknown>) : null;
  if (!share || !provider || d.payment !== "direct_to_provider") return null;
  return {
    provider: String(provider.name ?? ""),
    name: String(share.name ?? ""),
    phone: String(share.phone ?? ""),
    address: String(share.address ?? ""),
    preferred: typeof d.preferred_time === "string" ? d.preferred_time : null,
  };
}

/**
 * An approval request. Shows exactly what is being approved, the cost and the
 * expiry. Nothing happens until the user presses Approve. High-risk requests
 * also need an explicit confirmation (checked again on the server).
 */
export function ApprovalCard({ id, summary, risk, amountMinor, expiresAt, details }: ApprovalCardProps) {
  const [state, action] = useActionState(decideApprovalAction, idle);
  const [confirmed, setConfirmed] = useState(false);
  const scope = scopeOf(details);
  const booking = bookingShareOf(details);

  return (
    <div role="group" aria-label="Approval request" className="mt-2 rounded-xl bg-amber-soft/60 p-4 ring-1 ring-amber/20">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
        <Hand className="size-4 text-amber" aria-hidden /> SwaDe is asking for your approval
      </p>
      <p className="mt-2 text-sm text-ink">{summary}</p>
      <dl className="mt-3 grid gap-1 text-xs text-ink-muted sm:grid-cols-2">
        <div>
          <dt className="inline font-medium text-ink">Impact: </dt>
          <dd className="inline">{RISK_COPY[risk]}</dd>
        </div>
        <div>
          <dt className="inline font-medium text-ink">{booking ? "Price (you pay the provider directly): " : "Cost: "}</dt>
          <dd className="inline">
            {amountMinor === null ? (booking ? "After inspection" : "No cost") : `₹${(amountMinor / 100).toLocaleString("en-IN")}`}
          </dd>
        </div>
        <div>
          <dt className="inline font-medium text-ink">Expires: </dt>
          <dd className="inline">
            <LocalTime iso={expiresAt} />
          </dd>
        </div>
      </dl>

      {scope.brief ? (
        <div className="mt-3 space-y-2 text-sm">
          <p className="text-ink">
            <span className="font-medium">Goes to: </span>
            {scope.providers.join(", ")}
          </p>
          <details className="rounded-lg bg-surface ring-1 ring-line" open>
            <summary className="cursor-pointer px-3 py-2 font-medium text-accent">Exactly what they&apos;ll receive</summary>
            <pre className="overflow-x-auto px-3 pb-3 font-sans text-sm leading-relaxed whitespace-pre-wrap text-ink">{scope.brief}</pre>
          </details>
          <p className="text-xs text-ink-muted">Not shared: your name, phone number, email or map location. Providers reply through SwaDe.</p>
        </div>
      ) : null}

      {booking ? (
        <div className="mt-3 space-y-1 rounded-lg bg-surface p-3 text-sm ring-1 ring-line" data-testid="booking-share">
          <p className="font-medium text-ink">Shared with {booking.provider} only after they confirm:</p>
          <ul className="text-ink-muted">
            <li>Name: {booking.name}</li>
            <li>Phone: {booking.phone}</li>
            <li>Address: {booking.address}</li>
          </ul>
          {booking.preferred ? <p className="text-ink-muted">Preferred time: {booking.preferred}</p> : null}
          <p className="text-xs text-ink-muted">
            If they decline or don&apos;t reply within a day, nothing is shared and nothing is booked. SwaDe doesn&apos;t take payment.
          </p>
        </div>
      ) : null}

      {state.status === "error" ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {state.message}
        </p>
      ) : null}

      <form action={action} className="mt-4 space-y-3">
        <input type="hidden" name="approvalId" value={id} />
        <input type="hidden" name="risk" value={risk} />
        {risk === "high" ? (
          <label className="flex items-start gap-2 text-sm text-ink">
            <input
              type="checkbox"
              name="confirm"
              value="yes"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-0.5 size-4 accent-[var(--accent)]"
            />
            <span>
              <ShieldAlert className="mr-1 inline size-3.5 text-danger" aria-hidden />I understand what I&apos;m approving.
            </span>
          </label>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <DecisionButton decision="approve" disabled={risk === "high" && !confirmed}>
            Approve
          </DecisionButton>
          <DecisionButton decision="decline" variant="secondary">
            Decline
          </DecisionButton>
        </div>
      </form>
    </div>
  );
}

function DecisionButton({
  decision,
  children,
  variant = "primary",
  disabled,
}: {
  decision: "approve" | "decline";
  children: React.ReactNode;
  variant?: "primary" | "secondary";
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" name="decision" value={decision} size="sm" variant={variant} disabled={pending || disabled}>
      {pending ? "Saving…" : children}
    </Button>
  );
}
