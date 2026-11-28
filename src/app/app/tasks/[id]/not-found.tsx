import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";

export default function TaskNotFound() {
  return (
    <div className="mx-auto max-w-md px-4 py-24 text-center">
      <h1 className="font-display text-4xl text-ink">We couldn&apos;t find that task.</h1>
      <p className="mt-3 text-ink-muted">It may have been removed, or the link isn&apos;t one of your tasks.</p>
      <Link href="/app" className={buttonClasses("primary", "md", "mt-6")}>
        Start a new task
      </Link>
    </div>
  );
}
