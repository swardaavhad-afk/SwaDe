import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { Container } from "@/components/ui/container";
import { signOutAction } from "@/server/auth/actions";
import { requireOnboardedUser } from "@/server/auth/dal";

/**
 * Customer workspace shell. Phase 3 replaces this with the full task
 * workspace (sidebar, conversation, task panels).
 *
 * The auth gate renders inside <Suspense> (Cache Components): the shell
 * prerenders, and the session check streams per request. RLS is the real
 * data boundary; this gate controls navigation.
 */
export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line bg-paper/90 backdrop-blur">
        <Container className="flex h-16 items-center justify-between gap-4">
          <Link href="/app" aria-label="SwaDe workspace">
            <Logo />
          </Link>
          <Suspense fallback={<div className="h-9 w-40 animate-pulse rounded-full bg-surface-muted" />}>
            <AccountMenu />
          </Suspense>
        </Container>
      </header>
      <main id="main" className="flex-1">
        <Suspense
          fallback={
            <Container className="max-w-3xl py-12">
              <div className="h-40 animate-pulse rounded-[1.5rem] bg-surface-muted" />
            </Container>
          }
        >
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

async function AccountMenu() {
  const { profile } = await requireOnboardedUser("/app");
  return (
    <nav aria-label="Account" className="flex items-center gap-1 text-sm">
      <span className="mr-2 hidden text-ink-muted sm:inline">{profile.full_name}</span>
      <Link href="/app/settings" className="rounded-full px-3 py-2 text-ink-muted hover:bg-surface-muted hover:text-ink">
        Settings
      </Link>
      <form action={signOutAction}>
        <button type="submit" className="rounded-full px-3 py-2 text-ink-muted hover:bg-surface-muted hover:text-ink">
          Sign out
        </button>
      </form>
    </nav>
  );
}
