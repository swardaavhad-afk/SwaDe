"use client";

import { LocateFixed, X } from "lucide-react";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { FormAlert, SelectField, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { saveOnboardingAction, type AuthFormState } from "@/server/auth/actions";

export interface ProfileDefaults {
  fullName: string;
  phone: string;
  preferredLanguage: "en" | "hi";
  locationLabel: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
}

type GeoState =
  | { status: "none" }
  | { status: "locating" }
  | { status: "set"; lat: number; lng: number }
  | { status: "error"; message: string };

const idle: AuthFormState = { status: "idle" };

export function ProfileForm({
  defaults,
  next,
  submitLabel,
}: {
  defaults: ProfileDefaults;
  next: string;
  submitLabel: string;
}) {
  const [state, action] = useActionState(saveOnboardingAction, idle);
  const [geo, setGeo] = useState<GeoState>(
    defaults.latitude !== null && defaults.longitude !== null
      ? { status: "set", lat: defaults.latitude, lng: defaults.longitude }
      : { status: "none" },
  );
  const err = state.status === "error" ? state : null;
  const v = (k: keyof ProfileDefaults) => err?.values?.[k] ?? String(defaults[k] ?? "");

  function locate() {
    if (!("geolocation" in navigator)) {
      setGeo({ status: "error", message: "Your browser doesn't support location. Type your area instead." });
      return;
    }
    setGeo({ status: "locating" });
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        setGeo({
          status: "set",
          // Round to ~1 km before it ever leaves the browser.
          lat: Math.round(pos.coords.latitude * 100) / 100,
          lng: Math.round(pos.coords.longitude * 100) / 100,
        }),
      () => setGeo({ status: "error", message: "We couldn't get your location. You can type your area instead." }),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 600_000 },
    );
  }

  return (
    <form action={action} className="space-y-5" noValidate>
      {err?.message ? <FormAlert>{err.message}</FormAlert> : null}
      <input type="hidden" name="next" value={next} />

      <TextField label="Your name" name="fullName" autoComplete="name" required defaultValue={v("fullName")} error={err?.fields?.fullName} />
      <TextField
        label="Mobile number"
        name="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        optional
        placeholder="98765 43210"
        defaultValue={v("phone").replace(/^\+91/, "")}
        hint="Used only for task updates and, with your approval, for a provider to reach you."
        error={err?.fields?.phone}
      />
      <SelectField
        label="Preferred language"
        name="preferredLanguage"
        defaultValue={v("preferredLanguage") || "en"}
        hint="SwaDe is in English for now. We'll use your choice as more languages arrive."
      >
        <option value="en">English</option>
        <option value="hi">हिन्दी (Hindi)</option>
      </SelectField>

      <fieldset className="space-y-4 rounded-2xl bg-paper p-4 ring-1 ring-line">
        <legend className="px-1 text-sm font-medium text-ink">Where do you usually need help?</legend>
        <p className="-mt-1 text-xs leading-relaxed text-ink-subtle">
          Helps SwaDe find providers who serve your area. You can type it, or share your approximate location. We never
          track you, and you can remove it any time.
        </p>
        <TextField
          label="Area / locality"
          name="locationLabel"
          optional
          placeholder="e.g. Kothrud"
          autoComplete="address-level3"
          defaultValue={v("locationLabel")}
          error={err?.fields?.locationLabel}
        />
        <TextField
          label="City"
          name="city"
          optional
          placeholder="e.g. Pune"
          autoComplete="address-level2"
          defaultValue={v("city")}
          error={err?.fields?.city}
        />

        {geo.status === "set" ? (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-accent-soft px-3.5 py-2.5 text-sm text-accent-ink">
            <span>Approximate location shared (to about 1 km).</span>
            <Button variant="ghost" size="sm" onClick={() => setGeo({ status: "none" })} aria-label="Remove shared location">
              <X className="size-4" aria-hidden /> Remove
            </Button>
            <input type="hidden" name="latitude" value={geo.lat} />
            <input type="hidden" name="longitude" value={geo.lng} />
            <input type="hidden" name="locationConsent" value="on" />
          </div>
        ) : (
          <Button variant="secondary" size="sm" onClick={locate} disabled={geo.status === "locating"}>
            <LocateFixed className="size-4" aria-hidden />
            {geo.status === "locating" ? "Getting location…" : "Use my approximate location"}
          </Button>
        )}
        {geo.status === "error" ? <p className="text-sm text-danger">{geo.message}</p> : null}
      </fieldset>

      <SubmitButton className="w-full" pendingLabel="Saving…">
        {submitLabel}
      </SubmitButton>
    </form>
  );
}
