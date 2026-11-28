import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { buttonClasses } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main id="main" className="flex flex-1 flex-col items-center justify-center px-4 py-24 text-center">
      <Logo />
      <h1 className="mt-10 font-display text-5xl text-ink">We couldn&apos;t find that page.</h1>
      <p className="mt-4 max-w-md text-lg text-ink-muted">The link may be old or mistyped.</p>
      <Link href="/" className={buttonClasses("primary", "md", "mt-8")}>
        Back to home
      </Link>
    </main>
  );
}
