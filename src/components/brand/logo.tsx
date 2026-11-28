import { cn } from "@/lib/cn";

/**
 * SwaDe mark: an "S" drawn as a route that arrives at a destination dot,
 * a request travelling to an outcome. Keep in sync with src/app/icon.svg.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-7", className)}>
      <rect width="32" height="32" rx="9" fill="var(--accent)" />
      <path
        d="M22 9.75h-8.25a3.25 3.25 0 0 0 0 6.5h4.5a3.25 3.25 0 0 1 0 6.5H15.5"
        fill="none"
        stroke="var(--paper)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="10.75" cy="22.75" r="2.25" fill="var(--paper)" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark />
      <span className="text-[1.15rem] font-semibold tracking-[-0.02em] text-ink">
        Swa<span className="text-accent">De</span>
      </span>
    </span>
  );
}
