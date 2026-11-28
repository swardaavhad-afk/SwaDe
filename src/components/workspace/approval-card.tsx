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
}

/**
 * An approval request. Shows exactly what is being approved, the cost and the
 * expiry. Nothing happens until the user presses Approve. High-risk requests
 * also need an explicit confirmation (checked again on the server).
 */
export function ApprovalCard({ id, summary, risk, amountMinor, expiresAt }: ApprovalCardProps) {
  const [state, action] = useActionState(decideApprovalAction, idle);
  const [confirmed, setConfirmed] = useState(false);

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
          <dt className="inline font-medium text-ink">Cost: </dt>
          <dd className="inline">{amountMinor === null ? "No cost" : `₹${(amountMinor / 100).toLocaleString("en-IN")}`}</dd>
        </div>
        <div>
          <dt className="inline font-medium text-ink">Expires: </dt>
          <dd className="inline">
            <LocalTime iso={expiresAt} />
          </dd>
        </div>
      </dl>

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
