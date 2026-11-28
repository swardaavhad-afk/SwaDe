import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";

export function AccountsUnavailable() {
  return (
    <div className="rounded-[1.5rem] bg-surface p-8 ring-1 ring-line">
      <h1 className="font-display text-4xl text-ink">Sign-ups aren&apos;t open yet.</h1>
      <p className="mt-3 leading-relaxed text-ink-muted">
        SwaDe is in early development and accounts aren&apos;t switched on in this environment.
      </p>
      <Link href="/" className={buttonClasses("secondary", "md", "mt-6")}>
        Back to home
      </Link>
    </div>
  );
}
