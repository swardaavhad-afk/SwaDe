import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Container } from "@/components/ui/container";

/** Provider-facing pages (inbox). Signed-in providers only; checked in each page. */
export default function ProviderLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line">
        <Container className="flex h-14 items-center justify-between gap-4">
          <Link href="/" aria-label="SwaDe home">
            <Logo />
          </Link>
          <nav aria-label="Provider" className="flex items-center gap-1 text-sm">
            <Link href="/providers/inbox" className="rounded-full px-3 py-1.5 text-ink-muted hover:bg-surface hover:text-ink">
              Inbox
            </Link>
            <Link href="/providers/join" className="rounded-full px-3 py-1.5 text-ink-muted hover:bg-surface hover:text-ink">
              My listing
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
