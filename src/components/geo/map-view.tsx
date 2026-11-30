"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import type { LatLng } from "@/domain/geo/nearby";
import { publicEnv } from "@/lib/env";

/**
 * Small Leaflet map. Loaded only in the browser. Tiles default to OpenStreetMap
 * (attribution required; fine for a low-traffic pilot) and are configurable via
 * NEXT_PUBLIC_MAP_TILE_URL / NEXT_PUBLIC_MAP_ATTRIBUTION.
 *
 * Provider markers are APPROXIMATE (~1 km, rounded by the database); the map
 * never receives a provider's exact base location.
 */

export interface MapMarker {
  lat: number;
  lng: number;
  label: string;
  tone?: "accent" | "amber" | "neutral";
}

const TILE_URL = publicEnv.NEXT_PUBLIC_MAP_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION =
  publicEnv.NEXT_PUBLIC_MAP_ATTRIBUTION ?? '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

const TONES = {
  accent: "#0f766e",
  amber: "#b45309",
  neutral: "#64748b",
} as const;

interface Overlay {
  you?: LatLng | null;
  radiusKm?: number;
  markers: MapMarker[];
  pin?: LatLng | null;
}

function drawOverlay(L: typeof import("leaflet"), map: import("leaflet").Map, layer: import("leaflet").LayerGroup, o: Overlay) {
  layer.clearLayers();
  const bounds: [number, number][] = [];
  if (o.you) {
    if (o.radiusKm)
      L.circle([o.you.lat, o.you.lng], {
        radius: o.radiusKm * 1000,
        color: TONES.accent,
        weight: 1,
        fillOpacity: 0.05,
      }).addTo(layer);
    L.circleMarker([o.you.lat, o.you.lng], {
      radius: 8,
      color: "#fff",
      weight: 2,
      fillColor: "#1d4ed8",
      fillOpacity: 1,
    })
      .bindTooltip("Service location")
      .addTo(layer);
    bounds.push([o.you.lat, o.you.lng]);
  }
  for (const m of o.markers) {
    L.circleMarker([m.lat, m.lng], {
      radius: 7,
      color: "#fff",
      weight: 2,
      fillColor: TONES[m.tone ?? "neutral"],
      fillOpacity: 0.9,
    })
      .bindTooltip(`${m.label} (approximate)`)
      .addTo(layer);
    bounds.push([m.lat, m.lng]);
  }
  if (o.pin) {
    L.circleMarker([o.pin.lat, o.pin.lng], {
      radius: 9,
      color: "#fff",
      weight: 2,
      fillColor: "#dc2626",
      fillOpacity: 1,
    })
      .bindTooltip("Your pin")
      .addTo(layer);
  }
  if (bounds.length > 1) map.fitBounds(bounds, { padding: [24, 24], maxZoom: 15 });
  else if (o.you) map.setView([o.you.lat, o.you.lng], Math.max(map.getZoom(), 13));
  // A pin set from a place search may be off-screen: bring it into view.
  if (o.pin && !map.getBounds().contains([o.pin.lat, o.pin.lng])) map.setView([o.pin.lat, o.pin.lng], Math.max(map.getZoom(), 14));
}

export function MapView({
  center,
  zoom = 13,
  you,
  radiusKm,
  markers = [],
  onPick,
  pin,
  label,
  className = "h-64",
}: {
  center: LatLng;
  zoom?: number;
  /** The customer's (rounded) service location. */
  you?: LatLng | null;
  radiusKm?: number;
  markers?: MapMarker[];
  /** When set, tapping the map picks a point. */
  onPick?: (p: LatLng) => void;
  pin?: LatLng | null;
  label: string;
  className?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const layerRef = useRef<import("leaflet").LayerGroup | null>(null);
  const pickRef = useRef(onPick);
  const overlay: Overlay = { you, radiusKm, markers, pin };
  const overlayRef = useRef(overlay);
  const initial = useRef({ center, zoom });
  const overlayKey = JSON.stringify(overlay);

  useEffect(() => {
    pickRef.current = onPick;
    overlayRef.current = overlay;
  });

  // Create the map once (Leaflet is browser-only, so it's imported here).
  useEffect(() => {
    let cancelled = false;
    void import("leaflet").then((L) => {
      if (cancelled || !el.current || mapRef.current) return;
      const { center: c, zoom: z } = initial.current;
      const map = L.map(el.current, { scrollWheelZoom: false }).setView([c.lat, c.lng], z);
      L.tileLayer(TILE_URL, { maxZoom: 18, attribution: ATTRIBUTION }).addTo(map);
      const layer = L.layerGroup().addTo(map);
      map.on("click", (e) => pickRef.current?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
      mapRef.current = map;
      layerRef.current = layer;
      drawOverlay(L, map, layer, overlayRef.current);
    });
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  // Redraw markers when they change.
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    void import("leaflet").then((L) => drawOverlay(L, map, layer, JSON.parse(overlayKey) as Overlay));
  }, [overlayKey]);

  return (
    <div ref={el} role="region" aria-label={label} className={`z-0 w-full overflow-hidden rounded-xl ring-1 ring-line ${className}`} />
  );
}
