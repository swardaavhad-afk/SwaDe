"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import { AVAILABILITY_HOURS } from "@/domain/providers/schemas";
import { setAvailabilityByStaffAction, setOwnAvailabilityAction, type ListingFormState } from "@/server/providers/actions";

const idle: ListingFormState = { status: "idle" };

/**
 * "Available now" controls. Only an explicit confirmation sets it, and it
 * expires on its own. Staff use it only right after the provider confirmed.
 */
export function AvailabilityControls({
  mode,
  providerId,
  availableUntil,
}: {
  mode: "staff" | "provider";
  providerId?: string;
  availableUntil: string | null;
}) {
  const [state, action] = useActionState(mode === "staff" ? setAvailabilityByStaffAction : setOwnAvailabilityAction, idle);
  const live = availableUntil && new Date(availableUntil) > new Date();
  const until = live
    ? new Date(availableUntil).toLocaleTimeString("en-IN", {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
        timeZone: "Asia/Kolkata",
      })
    : null;
  return (
    <form action={action} className="space-y-2">
      {providerId ? <input type="hidden" name="providerId" value={providerId} /> : null}
      <p className="text-sm text-ink" data-testid="availability-status">
        {until ? `Shown as available now until ${until}.` : "Not shown as available now."}
      </p>
      <p className="text-xs text-ink-subtle">
        {mode === "staff"
          ? "Use only right after the provider confirmed to you (e.g. by phone) that they can take work now."
          : "Customers nearby see you as available until this ends. It switches off on its own."}
      </p>
      <div className="flex flex-wrap gap-2">
        {AVAILABILITY_HOURS.map((h) => (
          <Choice key={h} value={String(h)} variant="secondary">
            {mode === "staff" ? `Confirmed: ${h} h` : `Available for ${h} h`}
          </Choice>
        ))}
        {live ? (
          <Choice value="clear" variant="secondary">
            Not available
          </Choice>
        ) : null}
      </div>
      {state.status === "error" ? (
        <p role="alert" className="text-sm text-danger">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

function Choice({ value, variant, children }: { value: string; variant: "primary" | "secondary"; children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" name="hours" value={value} size="sm" variant={variant} disabled={pending}>
      {children}
    </Button>
  );
}
