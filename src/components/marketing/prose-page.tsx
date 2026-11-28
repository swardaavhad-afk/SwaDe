import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Container, Eyebrow } from "@/components/ui/container";

/** Shared layout for simple content pages (about, privacy, terms…). */
export function ProsePage({
  eyebrow,
  title,
  lead,
  notice,
  children,
}: {
  eyebrow: string;
  title: string;
  lead?: string;
  /** e.g. "Draft — not yet in effect". Shown prominently. */
  notice?: string;
  children: ReactNode;
}) {
  return (
    <Container className="max-w-3xl py-16 sm:py-24">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h1 className="mt-3 font-display text-5xl leading-[1.02] text-ink sm:text-6xl">{title}</h1>
      {lead ? <p className="mt-5 text-xl leading-relaxed text-ink-muted">{lead}</p> : null}
      {notice ? (
        <Badge tone="amber" className="mt-6 py-1 text-sm">
          {notice}
        </Badge>
      ) : null}
      <div className="mt-12 space-y-10 text-[1.0625rem] leading-relaxed text-ink-muted [&_a]:text-accent [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mb-3 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-ink [&_li]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
        {children}
      </div>
    </Container>
  );
}
