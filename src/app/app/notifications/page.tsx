import type { Metadata } from "next";
import { Suspense } from "react";
import { LocalTime } from "@/components/workspace/local-time";
import { cn } from "@/lib/cn";
import { markAllReadAction, openNotificationAction } from "@/server/notifications/actions";
import { listMine } from "@/server/notifications/queries";

export const metadata: Metadata = { title: "Notifications", robots: { index: false } };

export default function NotificationsPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-8">
      <h1 className="text-lg font-semibold tracking-[-0.01em] text-ink">Notifications</h1>
      <p className="mt-1 text-sm text-ink-muted">
        Updates on your tasks, quotes and bookings. In the app only for now: SwaDe doesn&apos;t send email or SMS yet.
      </p>
      <Suspense fallback={<div className="mt-6 h-40 animate-pulse rounded-2xl bg-surface-muted" />}>
        <List />
      </Suspense>
    </div>
  );
}

async function List() {
  const items = await listMine();
  if (items.length === 0) {
    return <p className="mt-6 rounded-2xl bg-surface p-6 text-sm text-ink-muted ring-1 ring-line">No notifications yet.</p>;
  }
  const unread = items.filter((n) => !n.read_at).length;
  return (
    <div className="mt-6 space-y-3">
      {unread > 0 ? (
        <form action={markAllReadAction}>
          <button type="submit" className="text-sm font-medium text-accent hover:underline">
            Mark all {unread} as read
          </button>
        </form>
      ) : null}
      <ul className="space-y-2" aria-label="Notifications">
        {items.map((n) => (
          <li key={n.id} data-testid="notification">
            <form action={openNotificationAction}>
              <input type="hidden" name="id" value={n.id} />
              <button
                type="submit"
                className={cn(
                  "w-full rounded-xl p-4 text-left ring-1 transition-colors hover:bg-surface-muted",
                  n.read_at ? "bg-paper ring-line" : "bg-surface ring-accent/30",
                )}
              >
                <span className="flex items-start justify-between gap-3">
                  <span className={cn("text-sm text-ink", !n.read_at && "font-semibold")}>
                    {!n.read_at ? <span className="mr-1.5 inline-block size-2 rounded-full bg-accent align-middle" aria-label="Unread" /> : null}
                    {n.title}
                  </span>
                  <span className="shrink-0 text-xs text-ink-subtle">
                    <LocalTime iso={n.created_at} mode="relative" />
                  </span>
                </span>
                {n.body ? <span className="mt-1 block text-sm text-ink-muted">{n.body}</span> : null}
              </button>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
