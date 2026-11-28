import type { Metadata } from "next";
import { Suspense } from "react";
import { ActionForm } from "@/components/ops/action-form";
import { Badge } from "@/components/ui/badge";
import { Container } from "@/components/ui/container";
import { requireStaff } from "@/server/auth/dal";
import { addAreaAction, addSubcategoryAction, setCategoryActiveAction } from "@/server/catalog/actions";
import { listAreas, listCategories } from "@/server/catalog/service";

export const metadata: Metadata = { title: "Catalog · Team", robots: { index: false } };

const input =
  "rounded-lg bg-surface px-2.5 py-1.5 text-sm text-ink ring-1 ring-line-strong focus:outline-none focus:ring-2 focus:ring-accent/60";

export default function CatalogPage() {
  return (
    <Container className="max-w-4xl py-10">
      <h1 className="font-display text-4xl text-ink">Catalog</h1>
      <p className="mt-1 text-sm leading-relaxed text-ink-muted">
        Services, specialities and areas are data: changes here apply across onboarding, requests and search without code. An active
        service doesn&apos;t mean providers are available: customers are told honestly when none are listed. Only admins can make changes.
      </p>
      <Suspense fallback={<div className="mt-8 h-96 animate-pulse rounded-2xl bg-surface-muted" />}>
        <Catalog />
      </Suspense>
    </Container>
  );
}

async function Catalog() {
  const { role } = await requireStaff("/ops/catalog");
  const admin = role === "admin";
  const [categories, areas] = await Promise.all([listCategories(), listAreas()]);
  return (
    <div className="mt-8 space-y-8">
      <section aria-labelledby="areas-title" className="rounded-[1.5rem] bg-surface p-5 ring-1 ring-line">
        <h2 id="areas-title" className="text-base font-semibold text-ink">
          Service areas
        </h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {areas.map((a) => (
            <li key={a.id}>
              <Badge tone="accent">
                {a.locality}, {a.city}, {a.state}
              </Badge>
            </li>
          ))}
        </ul>
        {admin ? (
          <ActionForm action={addAreaAction} hidden={{}} label="Add area" className="mt-4">
            <input name="locality" placeholder="Locality (e.g. Gangapur Road)" aria-label="Locality" className={input} />
            <input name="city" placeholder="City" aria-label="City" defaultValue="Nashik" className={input} />
            <input name="state" placeholder="State" aria-label="State" defaultValue="Maharashtra" className={input} />
            <input name="centerLat" inputMode="decimal" placeholder="Center latitude (optional)" aria-label="Center latitude" className={input} />
            <input name="centerLng" inputMode="decimal" placeholder="Center longitude (optional)" aria-label="Center longitude" className={input} />
            <input name="radiusKm" inputMode="decimal" placeholder="Radius km (default 2)" aria-label="Area radius in km" className={input} />
          </ActionForm>
        ) : null}
      </section>

      <section aria-labelledby="cats-title" className="rounded-[1.5rem] bg-surface p-5 ring-1 ring-line">
        <h2 id="cats-title" className="text-base font-semibold text-ink">
          Services
        </h2>
        <ul className="mt-3 divide-y divide-line">
          {categories.map((c) => (
            <li key={c.id} className="py-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-ink">
                    {c.label} <span className="font-mono text-xs text-ink-subtle">{c.id}</span>
                  </p>
                  <p className="text-xs text-ink-subtle">
                    {c.fields.length ? `Request fields: ${c.fields.map((f) => f.label).join(", ")}` : "No extra request fields"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={c.active ? "accent" : "neutral"}>{c.active ? "Active" : "Not offered"}</Badge>
                  {admin ? (
                    <ActionForm
                      action={setCategoryActiveAction}
                      hidden={{ categoryId: c.id, active: c.active ? "false" : "true" }}
                      label={c.active ? "Deactivate" : "Activate"}
                      variant="ghost"
                    />
                  ) : null}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {c.subcategories.map((s) => (
                  <Badge key={s.id} tone="neutral">
                    {s.label}
                  </Badge>
                ))}
              </div>
              {admin ? (
                <ActionForm action={addSubcategoryAction} hidden={{ categoryId: c.id }} label="Add speciality" variant="ghost" className="mt-2">
                  <input name="label" placeholder="New speciality" aria-label={`New speciality for ${c.label}`} className={input} />
                </ActionForm>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
