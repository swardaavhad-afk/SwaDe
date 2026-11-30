"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import type { LatLng } from "@/domain/geo/nearby";
import { PlaceSearch } from "@/components/geo/place-search";

const MapView = dynamic(() => import("@/components/geo/map-view").then((m) => m.MapView), {
  ssr: false,
  loading: () => <div className="h-56 w-full animate-pulse rounded-xl bg-paper ring-1 ring-line" />,
});

/**
 * Provider base location: a pin on the map (optional). Stored privately; customers
 * only ever see a rounded distance and a ~1 km approximate position.
 */
export function BaseLocationField({ center, initial, error }: { center: LatLng; initial: LatLng | null; error?: string }) {
  const [pin, setPin] = useState<LatLng | null>(initial);
  // ~1 m precision is plenty and avoids storing excessive digits.
  const fix = (n: number) => String(Math.round(n * 1e5) / 1e5);
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-ink">
        Base location <span className="font-normal text-ink-subtle">(optional)</span>
      </p>
      <p className="text-xs text-ink-subtle">
        Search for your area, then tap the map where the business works from. It&apos;s kept private: customers only see an approximate
        distance. With a base location, customers anywhere within your service radius can find you.
      </p>
      <PlaceSearch label="Find your area" onPick={(p) => setPin({ lat: p.lat, lng: p.lng })} />
      <MapView center={pin ?? center} zoom={13} pin={pin} onPick={setPin} label="Pick the provider's base location" className="h-56" />
      <input type="hidden" name="baseLat" value={pin ? fix(pin.lat) : ""} />
      <input type="hidden" name="baseLng" value={pin ? fix(pin.lng) : ""} />
      <div className="flex items-center gap-3 text-xs">
        <span className="text-ink-muted" data-testid="base-pin">
          {pin ? `Pinned at ${fix(pin.lat)}, ${fix(pin.lng)}` : "No pin yet"}
        </span>
        {pin ? (
          <button type="button" onClick={() => setPin(null)} className="font-medium text-accent hover:underline">
            Remove pin
          </button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
