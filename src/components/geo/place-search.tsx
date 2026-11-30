"use client";

import { Search } from "lucide-react";
import { useId, useState, useTransition } from "react";
import type { PlaceResult } from "@/domain/geo/geocode";
import { searchPlacesAction } from "@/server/geo/place-actions";

/**
 * Search for a locality or city in India (OpenStreetMap). One lookup per
 * explicit search, never per keystroke (the free service's usage policy).
 */
export function PlaceSearch({
  onPick,
  disabled,
  label = "Search for your area or city",
  placeholder = "e.g. Baner, Pune",
}: {
  onPick: (p: PlaceResult) => void;
  disabled?: boolean;
  label?: string;
  placeholder?: string;
}) {
  const id = useId();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function search() {
    setMessage(null);
    setResults([]);
    start(async () => {
      const r = await searchPlacesAction(q);
      if (r.ok) setResults(r.results);
      else setMessage(r.message);
    });
  }

  return (
    <div className="space-y-2" data-testid="place-search">
      <label htmlFor={id} className="text-sm text-ink-muted">
        {label}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (q.trim().length >= 3) search();
            }
          }}
          placeholder={placeholder}
          maxLength={120}
          className="min-w-0 flex-1 rounded-lg bg-paper px-3 py-2 text-sm text-ink ring-1 ring-line-strong"
        />
        <button
          type="button"
          onClick={search}
          disabled={disabled || pending || q.trim().length < 3}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium text-accent ring-1 ring-line-strong hover:bg-paper disabled:opacity-50"
        >
          <Search className="size-4" aria-hidden /> {pending ? "Searching…" : "Search"}
        </button>
      </div>
      {results.length > 0 ? (
        <ul className="divide-y divide-line overflow-hidden rounded-lg ring-1 ring-line" aria-label="Places found">
          {results.map((r) => (
            <li key={`${r.lat},${r.lng},${r.label}`}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  setResults([]);
                  setQ(r.label);
                  onPick(r);
                }}
                className="w-full px-3 py-2 text-left text-sm text-ink hover:bg-paper disabled:opacity-60"
              >
                {r.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {results.length > 0 ? (
        <p className="text-xs text-ink-subtle">
          Place data &copy;{" "}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline">
            OpenStreetMap
          </a>{" "}
          contributors.
        </p>
      ) : null}
      {message ? (
        <p role="alert" className="text-sm text-danger">
          {message}
        </p>
      ) : null}
    </div>
  );
}
