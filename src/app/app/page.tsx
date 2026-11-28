import type { Metadata } from "next";
import { Suspense } from "react";
import { TaskComposer } from "@/components/workspace/task-composer";
import { isAiAvailable } from "@/server/ai/registry";
import { requireOnboardedUser } from "@/server/auth/dal";

export const metadata: Metadata = { title: "New task", robots: { index: false } };

export default function NewTaskPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-4 py-10 sm:py-16">
      <Suspense fallback={<div className="h-14 w-2/3 animate-pulse rounded-xl bg-surface-muted" />}>
        <Greeting />
      </Suspense>
      <div className="mt-8">
        <TaskComposer />
      </div>
      <Suspense fallback={null}>
        <Footnote />
      </Suspense>
    </div>
  );
}

async function Greeting() {
  const { profile } = await requireOnboardedUser("/app");
  const first = profile.full_name?.split(" ")[0];
  return (
    <h1 className="font-display text-4xl leading-tight text-ink sm:text-5xl">
      {first ? `What do you need done, ${first}?` : "What do you need done?"}
    </h1>
  );
}

async function Footnote() {
  await requireOnboardedUser("/app");
  return (
    <p className="mt-8 text-sm leading-relaxed text-ink-subtle">
      {isAiAvailable()
        ? "SwaDe saves each request as a task you can track, and its AI assistant asks for any missing details. During early access SwaDe doesn't contact providers or book anything. Nothing happens on your behalf without your approval."
        : "SwaDe saves each request as a task you can track. During early access, SwaDe reads requests with simple rules and doesn't yet contact providers. Nothing happens on your behalf without your approval."}
    </p>
  );
}
