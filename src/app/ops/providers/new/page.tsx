import type { Metadata } from "next";
import { Suspense } from "react";
import { ProviderForm } from "@/components/providers/provider-form";
import { Container } from "@/components/ui/container";
import { requireStaff } from "@/server/auth/dal";
import { listCategories } from "@/server/catalog/service";
import { activeAreas } from "@/server/providers/service";

export const metadata: Metadata = { title: "Add provider · Team", robots: { index: false } };

export default function NewProviderPage() {
  return (
    <Container className="max-w-2xl py-10">
      <h1 className="font-display text-4xl text-ink">Add a provider</h1>
      <p className="mt-2 text-sm leading-relaxed text-ink-muted">
        Only add businesses that agreed to be listed and contacted by SwaDe. Record how you got the details. New providers start as
        &ldquo;pending&rdquo; and appear in customer searches only after you list them.
      </p>
      <div className="mt-6 rounded-[1.5rem] bg-surface p-6 ring-1 ring-line">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-surface-muted" />}>
          <Form />
        </Suspense>
      </div>
    </Container>
  );
}

async function Form() {
  await requireStaff("/ops/providers/new");
  const [areas, categories] = await Promise.all([activeAreas(), listCategories({ activeOnly: true })]);
  return <ProviderForm mode="staff" areas={areas} categories={categories} />;
}
