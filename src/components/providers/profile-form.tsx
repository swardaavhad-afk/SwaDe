"use client";

import { useActionState, useState } from "react";
import { Field, FormAlert, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { updateProfileAction, type PortalFormState } from "@/server/providers/portal-actions";
import { BaseLocationField } from "./base-location-field";
import type { AreaOption, CategoryOption } from "./provider-form";

const idle: PortalFormState = { status: "idle" };

export interface ProfileDefaults {
  businessName: string;
  phone: string;
  contactName: string | null;
  email: string | null;
  description: string | null;
  serviceDetails: string | null;
  languages: string[];
  yearsInBusiness: number | null;
  workingHours: string | null;
  base: { lat: number; lng: number } | null;
  serviceRadiusKm: number | null;
  acceptsScheduling: boolean;
  categories: string[];
  subcategories: string[];
  areaSlugs: string[];
}

/** The provider edits their own profile. Business name and phone are changed through the SwaDe team. */
export function ProfileForm({ defaults, areas, categories }: { defaults: ProfileDefaults; areas: AreaOption[]; categories: CategoryOption[] }) {
  const [state, action] = useActionState(updateProfileAction, idle);
  const err = state.status === "error" ? state : null;
  const v = (k: string, d: string) => {
    const val = err?.values?.[k];
    return typeof val === "string" ? val : d;
  };
  const list = (k: string, d: string[]) => {
    const val = err?.values?.[k];
    return Array.isArray(val) ? val : d;
  };
  const [selected, setSelected] = useState<string[]>(() => list("categories", defaults.categories));
  const subs = list("subcategoryIds", defaults.subcategories);
  const areaSel = list("areaSlugs", defaults.areaSlugs);

  return (
    <form action={action} className="space-y-5" noValidate aria-label="Your profile">
      {err?.message ? <FormAlert>{err.message}</FormAlert> : null}
      {state.status === "done" ? <FormAlert tone="accent">{state.message ?? "Saved."}</FormAlert> : null}

      <div className="grid gap-4 rounded-2xl bg-paper p-4 ring-1 ring-line sm:grid-cols-2">
        <div>
          <p className="text-xs font-medium text-ink-subtle uppercase">Business name</p>
          <p className="mt-0.5 text-ink">{defaults.businessName}</p>
        </div>
        <div>
          <p className="text-xs font-medium text-ink-subtle uppercase">Mobile number (private)</p>
          <p className="mt-0.5 text-ink">{defaults.phone}</p>
        </div>
        <p className="text-xs text-ink-subtle sm:col-span-2">
          To change these, contact SwaDe: customers who already have your quotes know you by this name, and SwaDe uses this number to reach
          you.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Contact person" name="contactName" optional defaultValue={v("contactName", defaults.contactName ?? "")} />
        <TextField label="Email" name="email" type="email" optional defaultValue={v("email", defaults.email ?? "")} error={err?.fields?.email} />
      </div>
      <TextField label="What you offer" name="description" optional defaultValue={v("description", defaults.description ?? "")} error={err?.fields?.description} />

      <Field label="Services" error={err?.fields?.categories ?? err?.fields?.subcategoryIds} hint="Adding a service is reviewed by the SwaDe team; your listing stays live meanwhile.">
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
                        <input type="checkbox" name="subcategoryIds" value={s.id} defaultChecked={subs.includes(s.id)} className="accent-[var(--accent)]" />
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
        label="Charges"
        name="serviceDetails"
        optional
        placeholder="e.g. Visit charge ₹200, work quoted after inspection"
        hint="Shown to customers as stated by you. SwaDe never estimates prices."
        defaultValue={v("serviceDetails", defaults.serviceDetails ?? "")}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label="Working hours" name="workingHours" optional defaultValue={v("workingHours", defaults.workingHours ?? "")} />
        <TextField
          label="Years in business"
          name="yearsInBusiness"
          optional
          inputMode="numeric"
          defaultValue={v("yearsInBusiness", defaults.yearsInBusiness === null ? "" : String(defaults.yearsInBusiness))}
          error={err?.fields?.yearsInBusiness}
        />
        <TextField label="Languages" name="languages" optional defaultValue={v("languages", defaults.languages.join(", "))} error={err?.fields?.languages} />
      </div>

      <Field label="Areas served" optional hint="Optional when you pin a base location below: then customers within your service radius find you anywhere." error={err?.fields?.areaSlugs}>
        {({ describedBy }) => (
          <div aria-describedby={describedBy} className="flex flex-wrap gap-2">
            {areas.map((a) => (
              <label key={a.slug} className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-sm ring-1 ring-line">
                <input type="checkbox" name="areaSlugs" value={a.slug} defaultChecked={areaSel.includes(a.slug)} className="accent-[var(--accent)]" />
                {a.locality}, {a.city}
              </label>
            ))}
          </div>
        )}
      </Field>

      <div className="space-y-4 rounded-2xl bg-paper p-4 ring-1 ring-line">
        <BaseLocationField center={defaults.base ?? mapCenter(areas)} initial={defaults.base} error={err?.fields?.baseLat} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Travels up to (km)"
            name="serviceRadiusKm"
            optional
            inputMode="decimal"
            hint="Only used with a base location."
            defaultValue={v("serviceRadiusKm", defaults.serviceRadiusKm === null ? "" : String(defaults.serviceRadiusKm))}
            error={err?.fields?.serviceRadiusKm}
          />
          <label className="flex items-start gap-2 self-center text-sm text-ink">
            <input
              type="checkbox"
              name="acceptsScheduling"
              value="yes"
              defaultChecked={err ? v("acceptsScheduling", "") === "yes" : defaults.acceptsScheduling}
              className="mt-0.5 accent-[var(--accent)]"
            />
            Accepts requests scheduled in advance
          </label>
        </div>
      </div>

      <SubmitButton pendingLabel="Saving…">Save changes</SubmitButton>
    </form>
  );
}

function mapCenter(areas: AreaOption[]): { lat: number; lng: number } {
  const a = areas.find((x) => x.center_lat != null && x.center_lng != null);
  return a ? { lat: Number(a.center_lat), lng: Number(a.center_lng) } : { lat: 20.0, lng: 73.79 };
}
