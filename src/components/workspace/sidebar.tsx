import { Bell, LogOut, Plus, Settings } from "lucide-react";
import Link from "next/link";
import { TERMINAL_STATES } from "@/domain/tasks/states";
import { signOutAction } from "@/server/auth/actions";
import { requireOnboardedUser } from "@/server/auth/dal";
import { unreadCount } from "@/server/notifications/queries";
import { listMyTasks, type TaskListItem } from "@/server/tasks/queries";
import { SidebarLink } from "./sidebar-link";
import { StateDot } from "./state-badge";

const CLOSED_PREVIEW = 5;

/** Workspace navigation. Server component: render inside <Suspense>. */
export async function SidebarContent() {
  const [{ profile }, tasks, unread] = await Promise.all([requireOnboardedUser("/app"), listMyTasks(), unreadCount()]);
  const active = tasks.filter((t) => !TERMINAL_STATES.has(t.state));
  const closed = tasks.filter((t) => TERMINAL_STATES.has(t.state));

  return (
    <div className="flex h-full flex-col">
      <div className="p-3">
        <Link
          href="/app"
          className="flex h-11 items-center justify-center gap-2 rounded-full bg-ink text-sm font-medium text-paper transition-colors hover:bg-ink/85"
        >
          <Plus className="size-4" aria-hidden /> New task
        </Link>
      </div>

      <nav aria-label="Tasks" className="min-h-0 flex-1 space-y-6 overflow-y-auto px-3 pb-4">
        <TaskGroup title="Active" tasks={active} empty="No active tasks yet." />
        {closed.length > 0 ? (
          <TaskGroup
            title="Closed"
            tasks={closed.slice(0, CLOSED_PREVIEW)}
            footer={
              closed.length > CLOSED_PREVIEW ? (
                <Link href="/app/tasks?view=closed" className="block px-3 py-1.5 text-xs text-accent hover:underline">
                  See all {closed.length} closed tasks
                </Link>
              ) : null
            }
          />
        ) : null}
        <SidebarLink href="/app/tasks" exact className="text-xs">
          All tasks
        </SidebarLink>
      </nav>

      <div className="space-y-1 border-t border-line p-3">
        <p className="truncate px-3 pb-1 text-xs text-ink-subtle">Signed in as {profile.full_name}</p>
        <SidebarLink href="/app/notifications">
          <Bell className="size-4" aria-hidden /> Notifications
          {unread > 0 ? (
            <span className="ml-auto rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-white" data-testid="unread-count">
              {unread > 99 ? "99+" : unread}
              <span className="sr-only"> unread</span>
            </span>
          ) : null}
        </SidebarLink>
        <SidebarLink href="/app/settings">
          <Settings className="size-4" aria-hidden /> Settings
        </SidebarLink>
        <form action={signOutAction}>
          <button
            type="submit"
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-ink-muted transition-colors hover:bg-surface/70 hover:text-ink"
          >
            <LogOut className="size-4" aria-hidden /> Sign out
          </button>
        </form>
      </div>
    </div>
  );
}

function TaskGroup({
  title,
  tasks,
  empty,
  footer,
}: {
  title: string;
  tasks: TaskListItem[];
  empty?: string;
  footer?: React.ReactNode;
}) {
  return (
    <section aria-label={title}>
      <h2 className="px-3 pb-1.5 text-[0.6875rem] font-semibold tracking-[0.08em] text-ink-subtle uppercase">{title}</h2>
      {tasks.length === 0 ? (
        <p className="px-3 py-1 text-sm text-ink-subtle">{empty}</p>
      ) : (
        <ul className="space-y-0.5">
          {tasks.map((t) => (
            <li key={t.id}>
              <SidebarLink href={`/app/tasks/${t.id}`}>
                <StateDot state={t.state} />
                <span className="truncate">{t.title}</span>
              </SidebarLink>
            </li>
          ))}
        </ul>
      )}
      {footer}
    </section>
  );
}

export function SidebarSkeleton() {
  return (
    <div className="space-y-3 p-3" aria-busy="true" aria-label="Loading tasks">
      <div className="h-11 animate-pulse rounded-full bg-surface-muted" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-8 animate-pulse rounded-xl bg-surface-muted" />
      ))}
    </div>
  );
}
