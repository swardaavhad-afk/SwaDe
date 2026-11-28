"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * Renders a timestamp in the viewer's own timezone. The server renders an
 * ISO date (stable), and the client swaps in the local format after hydration.
 */
export function LocalTime({ iso, mode = "datetime" }: { iso: string; mode?: "datetime" | "relative" | "date" }) {
  const isClient = useSyncExternalStore(subscribe, () => true, () => false);
  const d = new Date(iso);
  let text = iso.slice(0, 10);
  if (isClient) {
    if (mode === "relative") text = relative(d);
    else if (mode === "date") text = d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
    else
      text = d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
  }
  return (
    <time dateTime={iso} title={isClient ? d.toLocaleString("en-IN") : iso}>
      {text}
    </time>
  );
}

function relative(d: Date): string {
  const s = Math.round((Date.now() - d.getTime()) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const days = Math.round(h / 24);
  if (days < 7) return `${days} d ago`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}
