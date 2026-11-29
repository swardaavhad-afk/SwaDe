import { Bell } from "lucide-react";
import Link from "next/link";
import { unreadCount } from "@/server/notifications/queries";

/** Bell link with the unread count (signed-in user, RLS). Session-dependent: render inside <Suspense>. */
export async function NotificationBell() {
  const n = await unreadCount();
  return (
    <Link
      href="/app/notifications"
      aria-label={n > 0 ? `Notifications, ${n} unread` : "Notifications"}
      className="relative inline-flex size-10 items-center justify-center rounded-full hover:bg-surface-muted"
    >
      <Bell className="size-5" aria-hidden />
      {n > 0 ? (
        <span
          className="absolute top-1 right-1 min-w-4 rounded-full bg-accent px-1 text-center text-[0.625rem] leading-4 font-medium text-white"
          aria-hidden
          data-testid="unread-count-mobile"
        >
          {n > 9 ? "9+" : n}
        </span>
      ) : null}
    </Link>
  );
}
