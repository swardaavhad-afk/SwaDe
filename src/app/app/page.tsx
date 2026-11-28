import type { Metadata } from "next";
import { Suspense } from "react";
import { SavedDraft } from "@/components/request/saved-draft";
import { Badge } from "@/components/ui/badge";
import { Container } from "@/components/ui/container";
import { requireOnboardedUser } from "@/server/auth/dal";

export const metadata: Metadata = { title: "Your workspace", robots: { index: false } };

export default function AppHome() {
  return (
    <Container className="max-w-3xl space-y-6 py-10 sm:py-14">
      <Suspense fallback={<div className="h-24 animate-pulse rounded-2xl bg-surface-muted" />}>
        <Greeting />
      </Suspense>
      <SavedDraft />
      <section className="rounded-[1.5rem] bg-accent-soft p-6 ring-1 ring-accent/10 sm:p-8">
        <Badge tone="amber">Being built</Badge>
        <h2 className="mt-3 text-lg font-semibold text-ink">Your task workspace is coming next</h2>
        <p className="mt-2 leading-relaxed text-ink-muted">
          Your account is set up. The next release adds the workspace where you&apos;ll describe tasks, answer
          SwaDe&apos;s questions, compare options and track progress. Nothing has been requested on your behalf.
        </p>
      </section>
    </Container>
  );
}

async function Greeting() {
  const { profile } = await requireOnboardedUser("/app");
  const first = profile.full_name?.split(" ")[0] ?? "there";
  return (
    <div>
      <h1 className="font-display text-5xl text-ink">Hello, {first}.</h1>
      <p className="mt-2 text-lg text-ink-muted">You&apos;re signed in to SwaDe.</p>
    </div>
  );
}
