import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClasses } from "@/components/ui/button";
import { LocalTime } from "@/components/workspace/local-time";
import { StateBadge } from "@/components/workspace/state-badge";
import { TERMINAL_STATES } from "@/domain/tasks/states";
import { cn } from "@/lib/cn";
import { listMyTasks } from "@/server/tasks/queries";

export const metadata: Metadata = { title: "Your tasks", robots: { index: false } };

const VIEWS = {
  active: { label: "Active", match: (s: string) => !TERMINAL_STATES.has(s as never) },
  completed: { label: "Completed", match: (s: string) => s === "COMPLETED" },
  closed: { label: "Cancelled & closed", match: (s: string) => s === "CANCELLED" || s === "UNSUPPORTED" },
} as const;
type View = keyof typeof VIEWS;

export default function TasksPage({ searchParams }: PageProps<"/app/tasks">) {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:py-14">
      <h1 className="font-display text-5xl text-ink">Your tasks</h1>
      <Suspense fallback={<div className="mt-8 h-64 animate-pulse rounded-[1.5rem] bg-surface-muted" />}>
        <TaskList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function TaskList({ searchParams }: { searchParams: PageProps<"/app/tasks">["searchParams"] }) {
  const params = await searchParams;
  const view: View = typeof params.view === "string" && params.view in VIEWS ? (params.view as View) : "active";
  const tasks = await listMyTasks();
  const shown = tasks.filter((t) => VIEWS[view].match(t.state));

  return (
    <>
      <nav aria-label="Filter tasks" className="mt-6 flex flex-wrap gap-2">
        {(Object.keys(VIEWS) as View[]).map((v) => {
          const count = tasks.filter((t) => VIEWS[v].match(t.state)).length;
          return (
            <Link
              key={v}
              href={`/app/tasks?view=${v}`}
              aria-current={v === view ? "page" : undefined}
              className={cn(
                "rounded-full px-4 py-1.5 text-sm ring-1 transition-colors",
                v === view ? "bg-ink text-paper ring-ink" : "bg-surface text-ink-muted ring-line hover:text-ink",
              )}
            >
              {VIEWS[v].label} <span className="opacity-70">({count})</span>
            </Link>
          );
        })}
      </nav>

      {shown.length === 0 ? (
        <div className="mt-8 rounded-[1.5rem] bg-surface p-10 text-center ring-1 ring-line">
          <p className="text-ink-muted">
            {view === "active"
              ? "No active tasks. Tell SwaDe what you need to get started."
              : view === "completed"
                ? "No completed tasks yet. Tasks are marked completed only once the work is confirmed done."
                : "Nothing cancelled or closed."}
          </p>
          {view === "active" ? (
            <Link href="/app" className={buttonClasses("primary", "md", "mt-5")}>
              New task
            </Link>
          ) : null}
        </div>
      ) : (
        <ul className="mt-8 divide-y divide-line rounded-[1.5rem] bg-surface ring-1 ring-line">
          {shown.map((t) => (
            <li key={t.id}>
              <Link href={`/app/tasks/${t.id}`} className="flex flex-col gap-2 p-5 hover:bg-surface-muted/50 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate font-medium text-ink">{t.title}</p>
                  <p className="text-xs text-ink-subtle">
                    Updated <LocalTime iso={t.updated_at} mode="relative" />
                  </p>
                </div>
                <StateBadge state={t.state} className="self-start sm:self-auto" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
