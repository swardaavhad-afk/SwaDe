import { MailCheck } from "lucide-react";

export function CheckEmail({ email, purpose }: { email: string; purpose: "confirm" | "signin" }) {
  return (
    <div className="rounded-[1.5rem] bg-surface p-8 text-center ring-1 ring-line" role="status">
      <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
        <MailCheck className="size-6" aria-hidden />
      </span>
      <h1 className="mt-5 font-display text-4xl text-ink">Check your email.</h1>
      <p className="mt-3 leading-relaxed text-ink-muted">
        If <span className="font-medium text-ink">{email}</span> can receive mail, we&apos;ve sent a link to{" "}
        {purpose === "confirm" ? "confirm your account" : "sign you in"}. Open it in this same browser.
      </p>
      <p className="mt-4 text-sm text-ink-subtle">Nothing there? Check spam, or wait a minute and try again.</p>
    </div>
  );
}
