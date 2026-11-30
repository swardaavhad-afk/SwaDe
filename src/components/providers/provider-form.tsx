"use client";

import { useActionState, useState } from "react";
import { Field, FormAlert, SelectField, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { BaseLocationField } from "./base-location-field";
import { createProviderAction, selfRegisterAction, type ProviderFormState } from "@/server/providers/actions";

const idle: ProviderFormState = { status: "idle" };

export interface AreaOption {
  slug: string;
  locality: string;
  city: string;
  center_lat?: number | null;
  center_lng?: number | null;
}

export interface CategoryOption {
  id: string;
  label: string;
  subcategories: { id: string; label: string }[];
}

/**
 * One form for both lawful entry paths, driven entirely by the catalog from
 * the database (services, specialities, areas): no per-category code.
 * - "staff": SwaDe team onboarding a provider who agreed to be listed (source + note required)
 * - "self":  a provider registering their own business (reviewed before listing)
 */
export function ProviderForm({ mode, areas, categories }: { mode: "staff" | "self"; areas: AreaOption[]; categories: CategoryOption[] }) {
  const [state, action] = useActionState(mode === "staff" ? createProviderAction : selfRegisterAction, idle);
  const err = state.status === "error" ? state : null;
  const v = (k: string) => {
    const val = err?.values?.[k];
    return typeof val === "string" ? val : "";
  };
  const list = (k: string) => {
    const val = err?.values?.[k];
    return Array.isArray(val) ? val : [];
  };
  const [selected, setSelected] = useState<string[]>(() => list("categories"));

  return (
    <form action={action} className="space-y-5" noValidate>
      {err?.message ? <FormAlert>{err.message}</FormAlert> : null}

      <TextField label="Business name" name="businessName" required defaultValue={v("businessName")} error={err?.fields?.businessName} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Contact person" name="contactName" optional defaultValue={v("contactName")} />
        <TextField
          label="Mobile number"
          name="phone"
          type="tel"
          inputMode="tel"
          required
          placeholder="98765 43210"
          defaultValue={v("phone")}
          hint="Kept private. Customers don't see it. SwaDe uses it to coordinate requests."
          error={err?.fields?.phone}
        />
      </div>
      <TextField label="Email" name="email" type="email" optional defaultValue={v("email")} error={err?.fields?.email} />
      <TextField
        label="What you offer"
        name="description"
        optional
        placeholder="e.g. Repairs and installation, same-day visits within 5 km"
        defaultValue={v("description")}
      />

      <Field label="Services" error={err?.fields?.categories ?? err?.fields?.subcategoryIds}>
        {({ describedBy }) => (
          <div aria-describedby={describedBy} className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {categories.map((c) => (
                <label key={c.id} className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-sm ring-1 ring-line">
                  <input
                    type="checkbox"
                    name="categories"
                    value={c.id}
                    checked={selected.includes(c.id)}
                    onChange={(e) => setSelected((s) => (e.target.checked ? [...s, c.id] : s.filter((x) => x !== c.id)))}
                    className="accent-[var(--accent)]"
                  />
                  {c.label}
                </label>
              ))}
            </div>
            {categories
              .filter((c) => selected.includes(c.id) && c.subcategories.length > 0)
              .map((c) => (
                <fieldset key={c.id} className="rounded-xl bg-paper p-3 ring-1 ring-line">
                  <legend className="px-1 text-xs font-medium text-ink-muted">{c.label}: specialities (optional)</legend>
                  <div className="flex flex-wrap gap-2">
                    {c.subcategories.map((s) => (
                      <label key={s.id} className="inline-flex items-center gap-1.5 text-sm text-ink">
                        <input
                          type="checkbox"
                          name="subcategoryIds"
                          value={s.id}
                          defaultChecked={list("subcategoryIds").includes(s.id)}
                          className="accent-[var(--accent)]"
                        />
                        {s.label}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
          </div>
        )}
      </Field>

      <TextField
        label="Charges (optional)"
        name="serviceDetails"
        optional
        placeholder="e.g. Visit charge ₹200, work quoted after inspection"
        hint="Shown to customers as stated by the provider. SwaDe never estimates prices."
        defaultValue={v("serviceDetails")}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField
          label="Working hours"
          name="workingHours"
          optional
          placeholder="e.g. Mon–Sat, 9am–7pm"
          defaultValue={v("workingHours")}
        />
        <TextField
          label="Years in business"
          name="yearsInBusiness"
          optional
          inputMode="numeric"
          defaultValue={v("yearsInBusiness")}
          error={err?.fields?.yearsInBusiness}
        />
        <TextField
          label="Languages"
          name="languages"
          optional
          placeholder="Marathi, Hindi"
          defaultValue={v("languages")}
          error={err?.fields?.languages}
        />
      </div>

      <Field label="Areas served" optional hint="Optional when you pin a base location below: then customers within your service radius find you anywhere." error={err?.fields?.areaSlugs}>
        {({ describedBy }) => (
          <div aria-describedby={describedBy} className="flex flex-wrap gap-2">
            {areas.map((a) => (
              <label key={a.slug} className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-sm ring-1 ring-line">
                <input
                  type="checkbox"
                  name="areaSlugs"
                  value={a.slug}
                  defaultChecked={err ? list("areaSlugs").includes(a.slug) : false}
                  className="accent-[var(--accent)]"
                />
                {a.locality}, {a.city}
              </label>
            ))}
          </div>
        )}
      </Field>

      <div className="space-y-4 rounded-2xl bg-paper p-4 ring-1 ring-line">
        <BaseLocationField
          center={mapCenter(areas)}
          initial={v("baseLat") && v("baseLng") ? { lat: Number(v("baseLat")), lng: Number(v("baseLng")) } : null}
          error={err?.fields?.baseLat}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Travels up to (km)"
            name="serviceRadiusKm"
            optional
            inputMode="decimal"
            placeholder="5"
            hint="Only used with a base location."
            defaultValue={v("serviceRadiusKm")}
            error={err?.fields?.serviceRadiusKm}
          />
          <label className="flex items-start gap-2 self-center text-sm text-ink">
            <input
              type="checkbox"
              name="acceptsScheduling"
              value="yes"
              defaultChecked={err ? v("acceptsScheduling") === "yes" : false}
              className="mt-0.5 accent-[var(--accent)]"
            />
            Accepts requests scheduled in advance
          </label>
        </div>
      </div>

      {mode === "staff" ? (
        <div className="space-y-4 rounded-2xl bg-paper p-4 ring-1 ring-line">
          <SelectField
            label="How was this record obtained?"
            name="source"
            defaultValue={v("source") || "operator_onboarding"}
            error={err?.fields?.source}
          >
            <option value="operator_onboarding">Directly from the provider (in person, by phone)</option>
            <option value="partnership">Through a partner, with the provider&apos;s consent</option>
            <option value="permitted_source">From a data source that permits this use</option>
          </SelectField>
          <TextField
            label="Source note"
            name="sourceNote"
            required
            placeholder="e.g. Met at the local market on 28 Nov. Agreed to be listed and contacted."
            hint="Required for every record. Never add providers from scraped websites or directories."
            defaultValue={v("sourceNote")}
            error={err?.fields?.sourceNote}
          />
        </div>
      ) : null}

      <label className="flex items-start gap-2 text-sm text-ink">
        <input
          type="checkbox"
          name="consent"
          value="yes"
          defaultChecked={v("consent") === "yes"}
          className="mt-0.5 size-4 accent-[var(--accent)]"
        />
        <span>
          {mode === "staff"
            ? "The provider has agreed to be listed on SwaDe and to be contacted by SwaDe about customer requests."
            : "I agree to SwaDe listing my business and contacting me about customer requests."}
        </span>
      </label>
      {err?.fields?.consent ? <p className="-mt-3 text-sm text-danger">{err.fields.consent}</p> : null}

      <SubmitButton pendingLabel="Saving…">{mode === "staff" ? "Add provider for review" : "Register my business"}</SubmitButton>
    </form>
  );
}

function mapCenter(areas: AreaOption[]): { lat: number; lng: number } {
  const a = areas.find((x) => x.center_lat != null && x.center_lng != null);
  return a ? { lat: Number(a.center_lat), lng: Number(a.center_lng) } : { lat: 20.0, lng: 73.79 };
}
