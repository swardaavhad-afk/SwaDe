import { cn } from "@/lib/cn";
import type { HTMLAttributes } from "react";

export type BadgeTone = "neutral" | "accent" | "amber" | "danger";

const tones: Record<BadgeTone, string> = {
  neutral: "bg-surface-muted text-ink-muted ring-line",
  accent: "bg-accent-soft text-accent-ink ring-accent/15",
  amber: "bg-amber-soft text-amber ring-amber/15",
  danger: "bg-danger-soft text-danger ring-danger/15",
};

export function Badge({ tone = "neutral", className, ...props }: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset",
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}
