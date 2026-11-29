import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { NotificationBell } from "@/components/workspace/notification-bell";
import { MobileNav } from "@/components/workspace/mobile-nav";
import { SidebarContent, SidebarSkeleton } from "@/components/workspace/sidebar";
import { requireOnboardedUser } from "@/server/auth/dal";

/**
 * Customer workspace: sidebar (tasks, settings) + main area.
 * Session-dependent parts stream inside <Suspense> (Cache Components). The
 * gate controls navigation; RLS is the real data boundary.
 */
export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col lg:grid lg:grid-cols-[17rem_1fr]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-paper"
      >
        Skip to content
      </a>

      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface-muted/40 lg:flex">
        <div className="flex h-16 shrink-0 items-center px-5">
          <Link href="/app" aria-label="New task">
            <Logo />
          </Link>
        </div>
        <div className="min-h-0 flex-1">
          <Suspense fallback={<SidebarSkeleton />}>
            <SidebarContent />
          </Suspense>
        </div>
      </aside>

      <MobileNav
        actions={
          <Suspense fallback={null}>
            <NotificationBell />
          </Suspense>
        }
      >
        <Suspense fallback={<SidebarSkeleton />}>
          <SidebarContent />
        </Suspense>
      </MobileNav>

      <main id="main" className="flex min-w-0 flex-1 flex-col">
        <Suspense fallback={<MainSkeleton />}>
          <Gate>{children}</Gate>
        </Suspense>
      </main>
    </div>
  );
}

async function Gate({ children }: { children: React.ReactNode }) {
  await requireOnboardedUser("/app");
  return <>{children}</>;
}

function MainSkeleton() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-12" aria-busy="true">
      <div className="h-10 w-2/3 animate-pulse rounded-xl bg-surface-muted" />
      <div className="h-36 animate-pulse rounded-[1.5rem] bg-surface-muted" />
    </div>
  );
}
