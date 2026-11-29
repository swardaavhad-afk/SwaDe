import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Suspense } from "react";
import { Container } from "@/components/ui/container";
import { unreadCount } from "@/server/notifications/queries";

/** Provider-facing pages (inbox). Signed-in providers only; checked in each page. */
export default function ProviderLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line">
        <Container className="flex h-14 items-center justify-between gap-4">
          <Link href="/" aria-label="SwaDe home" className="shrink-0">
            <Logo />
          </Link>
          <nav aria-label="Provider" className="-mr-2 flex min-w-0 items-center gap-1 overflow-x-auto pr-2 text-sm whitespace-nowrap">
            <Link href="/providers" className="rounded-full px-3 py-1.5 text-ink-muted hover:bg-surface hover:text-ink">
              Business
            </Link>
            <Link href="/providers/inbox" className="rounded-full px-3 py-1.5 text-ink-muted hover:bg-surface hover:text-ink">
              Inbox
            </Link>
            <Link href="/providers/profile" className="rounded-full px-3 py-1.5 text-ink-muted hover:bg-surface hover:text-ink">
              Profile
            </Link>
            <Link href="/app/notifications" className="rounded-full px-3 py-1.5 text-ink-muted hover:bg-surface hover:text-ink">
              Notifications
              <Suspense fallback={null}>
                <UnreadBadge />
              </Suspense>
            </Link>
          </nav>
        </Container>
      </header>
      <main id="main" className="flex-1">
        <Container className="py-8 sm:py-10">{children}</Container>
      </main>
    </div>
  );
}

/** Unread count for the signed-in user (RLS). Session-dependent: rendered inside Suspense. */
async function UnreadBadge() {
  const n = await unreadCount();
  return n > 0 ? (
    <span className="ml-1.5 rounded-full bg-accent px-1.5 py-0.5 text-xs font-medium text-white" data-testid="unread-count">
      {n > 99 ? "99+" : n}
      <span className="sr-only"> unread</span>
    </span>
  ) : null;
}
