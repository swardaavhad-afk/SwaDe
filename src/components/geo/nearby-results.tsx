"use client";

import { BadgeCheck, Expand, MapPin, Zap } from "lucide-react";
import dynamic from "next/dynamic";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Badge } from "@/components/ui/badge";
import { availabilityLabel, distanceLabel, withLiveAvailability, type LatLng, type LiveAvailability, type NearbyEntry } from "@/domain/geo/nearby";
import { widenSearchAction, type LocationFormState } from "@/server/geo/actions";

const MapView = dynamic(() => import("./map-view").then((m) => m.MapView), {
  ssr: false,
  loading: () => <div className="h-56 w-full animate-pulse rounded-xl bg-paper ring-1 ring-line" />,
});

const idle: LocationFormState = { status: "idle" };

/**
 * Nearby results: list + map. The list is the primary view (works without the
 * map). Availability labels are computed at render time from the stored
 * expiry, so an expired "available now" is never shown as live.
 */
export function NearbyResults({
  matches: stored,
  point,
  radiusKm,
  canWiden,
  taskId,
  live,
}: {
  live?: LiveAvailability | null;
  matches: NearbyEntry[];
  point: LatLng | null;
  radiusKm: number;
  canWiden: boolean;
  taskId?: string;
}) {
  const matches = stored.map((m) => withLiveAvailability(m, m.id, live));
  const markers = matches
    .filter((m) => m.approxLat !== null && m.approxLng !== null)
    .map((m) => ({
      lat: m.approxLat!,
      lng: m.approxLng!,
      label: m.businessName,
      tone: liveNow(m) ? ("accent" as const) : ("neutral" as const),
    }));
  return (
    <div className="mt-2 space-y-3">
      {matches.length > 0 ? (
        <ul className="space-y-2" aria-label="Providers found nearby">
          {matches.map((m) => (
            <li key={m.id} className="rounded-xl bg-paper p-3 ring-1 ring-line" data-testid="nearby-provider">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-ink">{m.businessName}</span>
                <span className="inline-flex items-center gap-1 text-xs text-ink-subtle">
                  <MapPin className="size-3" aria-hidden /> {distanceLabel(m)}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <Badge tone={liveNow(m) ? "accent" : m.availability === "scheduling" ? "amber" : "neutral"}>
                  {liveNow(m) ? <Zap className="size-3" aria-hidden /> : null}
                  {availabilityLabel(m)}
                </Badge>
                <Badge tone="neutral">
                  <BadgeCheck className="size-3" aria-hidden />
                  {m.verificationStatus === "submitted" ? "Verification submitted, not checked yet" : "Not verified yet"}
                </Badge>
              </div>
              {m.subcategories.length ? <p className="mt-1 text-xs text-ink-muted">Specialities: {m.subcategories.join(", ")}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {point ? (
        <div>
          <MapView
            center={point}
            you={point}
            radiusKm={radiusKm}
            markers={markers}
            label="Map of providers near the service location"
            className="h-56"
          />
          <p className="mt-1 text-xs text-ink-subtle">
            Provider positions are approximate (about 1 km). The circle shows the {radiusKm} km search area.
          </p>
        </div>
      ) : null}
      {canWiden && taskId ? <WidenSearch taskId={taskId} /> : null}
    </div>
  );
}

function liveNow(m: NearbyEntry): boolean {
  return m.availability === "available_now" && !!m.availableUntil && new Date(m.availableUntil) > new Date();
}

function WidenSearch({ taskId }: { taskId: string }) {
  const [state, action] = useActionState(widenSearchAction, idle);
  return (
    <form action={action}>
      <input type="hidden" name="taskId" value={taskId} />
      <WidenButton />
      {state.status === "error" ? (
        <p role="alert" className="mt-1 text-xs text-danger">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

function WidenButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline disabled:opacity-60"
    >
      <Expand className="size-3.5" aria-hidden /> {pending ? "Searching wider…" : "Search wider (up to 50 km)"}
    </button>
  );
}
