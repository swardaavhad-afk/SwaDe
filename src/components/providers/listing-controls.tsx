"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import { canChangeListing, type ListingStatus } from "@/domain/providers/schemas";
import { setListingAction, type ListingFormState } from "@/server/providers/actions";

const idle: ListingFormState = { status: "idle" };

const ACTIONS: {
  to: ListingStatus;
  label: string;
  variant: "primary" | "secondary";
}[] = [
  { to: "listed", label: "List in searches", variant: "primary" },
  { to: "unlisted", label: "Unlist", variant: "secondary" },
  { to: "rejected", label: "Reject", variant: "secondary" },
];

export function ListingControls({ providerId, status }: { providerId: string; status: ListingStatus }) {
  const [state, action] = useActionState(setListingAction, idle);
  const options = ACTIONS.filter((a) => canChangeListing(status, a.to));
  if (options.length === 0) return <p className="text-sm text-ink-muted">No further changes are possible for a {status} provider.</p>;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="providerId" value={providerId} />
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <Choice key={o.to} to={o.to} variant={o.variant}>
            {o.label}
          </Choice>
        ))}
      </div>
      {state.status === "error" ? (
        <p role="alert" className="text-sm text-danger">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

function Choice({ to, variant, children }: { to: ListingStatus; variant: "primary" | "secondary"; children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" name="to" value={to} size="sm" variant={variant} disabled={pending}>
      {children}
    </Button>
  );
}
