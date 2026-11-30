"use client";

import { Crosshair, MapPin, Map as MapIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { useActionState, useRef, useState, useTransition } from "react";
import { roundPoint, type LatLng } from "@/domain/geo/nearby";
import { setLocationAction, type LocationFormState } from "@/server/geo/actions";
import { PlaceSearch } from "./place-search";

const MapView = dynamic(() => import("./map-view").then((m) => m.MapView), {
  ssr: false,
  loading: () => <div className="h-64 w-full animate-pulse rounded-xl bg-paper ring-1 ring-line" />,
});

const idle: LocationFormState = { status: "idle" };

const SOURCE_COPY = {
  device: "Your device location (rounded to about 100 m)",
  map_pin: "A pin you placed on the map",
  area: "The center of the area or place you chose (approximate)",
} as const;

export interface AreaOption {
  slug: string;
  label: string;
  center: LatLng;
}

/**
 * Where the service is needed. Honest options:
 * - device location (only after the user taps the button; browser asks permission),
 * - a place searched on OpenStreetMap (approximate center),
 * - a pin on the map (manual adjustment),
 * - an area from the list (approximate fallback).
 * Coordinates are rounded in the browser AND on the server, and deleted when the task closes.
 */
export function LocationPicker({
  taskId,
  current,
  source,
  areas,
}: {
  taskId: string;
  current: LatLng | null;
  source: "device" | "map_pin" | "area" | null;
  areas: AreaOption[];
}) {
  const [state, action] = useActionState(setLocationAction, idle);
  const [pending, startTransition] = useTransition();
  const [mapOpen, setMapOpen] = useState(false);
  const [pin, setPin] = useState<LatLng | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const areaRef = useRef<HTMLSelectElement>(null);

  function submit(fields: Record<string, string>) {
    const fd = new FormData();
    fd.set("taskId", taskId);
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    startTransition(() => action(fd));
  }

  function shareDeviceLocation() {
    setGeoError(null);
    if (!("geolocation" in navigator)) {
      setGeoError("This browser can't share its location. Pick a point on the map or choose an area instead.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const p = roundPoint({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        submit({ lat: String(p.lat), lng: String(p.lng), source: "device" });
      },
      (err) => {
        setLocating(false);
        setGeoError(
          err.code === err.PERMISSION_DENIED
            ? "Location permission was not given. You can pick a point on the map or choose an area instead."
            : "Couldn't get your location. Pick a point on the map or choose an area instead.",
        );
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 },
    );
  }

  // Without a location yet, the map opens on India; the user zooms or searches.
  const fallbackCenter = current ?? { lat: 21.0, lng: 78.9 };
  const busy = pending || locating;

  return (
    <section aria-labelledby="loc-title" className="rounded-[1.25rem] bg-surface p-5 ring-1 ring-line sm:p-6">
      <h2 id="loc-title" className="flex items-center gap-1.5 text-base font-semibold text-ink">
        <MapPin className="size-4" aria-hidden /> Service location
      </h2>
      {current && source ? (
        <p className="mt-1 text-sm text-ink-muted" data-testid="location-set">
          Using: {SOURCE_COPY[source]}. Used only to find providers near you; deleted when the task closes.
        </p>
      ) : (
        <p className="mt-1 text-sm text-ink-muted">
          Share roughly where the service is needed so SwaDe can find providers nearby. It&apos;s rounded to about 100 m, used only for this
          task and deleted when the task closes.
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={shareDeviceLocation}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60"
        >
          <Crosshair className={`size-4 ${locating ? "animate-pulse" : ""}`} aria-hidden />
          {locating ? "Getting location…" : current ? "Use my current location again" : "Use my current location"}
        </button>
        <button
          type="button"
          onClick={() => {
            setMapOpen((v) => !v);
            setPin(null);
          }}
          aria-expanded={mapOpen}
          className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium text-accent ring-1 ring-line-strong hover:bg-paper"
        >
          <MapIcon className="size-4" aria-hidden /> {mapOpen ? "Close map" : current ? "Adjust on the map" : "Pick on the map"}
        </button>
      </div>

      <div className="mt-3">
        <PlaceSearch
          disabled={busy}
          onPick={(p) => submit({ lat: String(p.lat), lng: String(p.lng), placeLabel: p.label })}
        />
      </div>

      {mapOpen ? (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-ink-subtle">Tap the map where the service is needed.</p>
          <MapView
            center={fallbackCenter}
            zoom={current ? 14 : 5}
            you={current}
            pin={pin}
            onPick={(p) => setPin(roundPoint(p))}
            label="Pick the service location"
          />
          <button
            type="button"
            disabled={!pin || busy}
            onClick={() =>
              pin &&
              submit({
                lat: String(pin.lat),
                lng: String(pin.lng),
                source: "map_pin",
              })
            }
            className="rounded-full bg-accent px-3.5 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {pin ? "Use this pin" : "Tap the map to place a pin"}
          </button>
        </div>
      ) : null}

      {areas.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <label htmlFor="loc-area" className="text-ink-muted">
            Or choose an area:
          </label>
          <select
            id="loc-area"
            ref={areaRef}
            defaultValue=""
            className="rounded-lg bg-paper px-2 py-1.5 text-sm text-ink ring-1 ring-line-strong"
          >
            <option value="" disabled>
              Select…
            </option>
            {areas.map((a) => (
              <option key={a.slug} value={a.slug}>
                {a.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy}
            onClick={() => areaRef.current?.value && submit({ areaSlug: areaRef.current.value })}
            className="text-sm font-medium text-accent hover:underline disabled:opacity-60"
          >
            Use area
          </button>
        </div>
      ) : null}

      {pending ? <p className="mt-2 text-xs text-ink-subtle">Saving and searching nearby…</p> : null}
      {geoError ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {geoError}
        </p>
      ) : null}
      {state.status === "error" ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {state.message}
        </p>
      ) : null}
    </section>
  );
}
