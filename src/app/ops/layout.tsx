import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { Container } from "@/components/ui/container";
import { requireStaff } from "@/server/auth/dal";

/**
 * SwaDe team area. Gated server-side by role (operator/admin); everyone else
 * gets a 404. Roles are set in the database only.
 */
export default function OpsLayout({ children }: LayoutProps<"/ops">) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line bg-surface-muted/40">
        <Container className="flex h-14 min-w-0 items-center justify-between gap-4">
          <Link href="/ops/providers" className="flex shrink-0 items-center gap-2">
            <Logo />
            <span className="rounded-full bg-ink px-2 py-0.5 text-xs font-medium text-paper">Team</span>
          </Link>
          <nav aria-label="Team" className="-mr-2 flex min-w-0 items-center gap-1 overflow-x-auto pr-2 text-sm whitespace-nowrap">
            <Link href="/ops/issues" className="rounded-full px-3 py-1.5 text-ink-muted hover:bg-surface hover:text-ink">
              Issues
            </Link>
            <Link href="/ops/providers" className="rounded-full px-3 py-1.5 text-ink-muted hover:bg-surface hover:text-ink">
              Providers
            </Link>
            <Link href="/ops/dispatch" className="rounded-full px-3 py-1.5 text-ink-muted hover:bg-surface hover:text-ink">
              Dispatch
            </Link>
            <Link href="/ops/demand" className="rounded-full px-3 py-1.5 text-ink-muted hover:bg-surface hover:text-ink">
              Demand
            </Link>
            <Link href="/ops/catalog" className="rounded-full px-3 py-1.5 text-ink-muted hover:bg-surface hover:text-ink">
              Catalog
            </Link>
            <Link href="/app" className="rounded-full px-3 py-1.5 text-ink-muted hover:bg-surface hover:text-ink">
              Back to app
            </Link>
          </nav>
        </Container>
      </header>
      <main id="main" className="flex-1">
        <Suspense fallback={<Container className="py-10"><div className="h-40 animate-pulse rounded-2xl bg-surface-muted" /></Container>}>
          <Gate>{children}</Gate>
        </Suspense>
      </main>
    </div>
  );
}

async function Gate({ children }: { children: React.ReactNode }) {
  await requireStaff("/ops");
  return <>{children}</>;
}
