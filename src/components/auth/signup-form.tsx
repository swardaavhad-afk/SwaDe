"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FormAlert, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { signUpAction, type AuthFormState } from "@/server/auth/actions";
import { CheckEmail } from "./check-email";

const idle: AuthFormState = { status: "idle" };

/** `next` comes from the server page so the form is server-rendered (works before JS loads). */
export function SignUpForm({ next }: { next: string }) {
  const [state, action] = useActionState(signUpAction, idle);

  if (state.status === "check_email") return <CheckEmail email={state.email} purpose="confirm" />;
  const err = state.status === "error" ? state : null;

  return (
    <div className="rounded-[1.5rem] bg-surface p-6 ring-1 ring-line sm:p-8">
      <h1 className="font-display text-4xl text-ink">Create your account.</h1>
      <p className="mt-2 text-ink-muted">It takes a minute. We only ask for what we need.</p>

      <form action={action} className="mt-6 space-y-4" noValidate>
        {err?.message ? <FormAlert>{err.message}</FormAlert> : null}
        <input type="hidden" name="next" value={next} />
        <TextField
          label="Your name"
          name="fullName"
          autoComplete="name"
          required
          defaultValue={err?.values?.fullName}
          error={err?.fields?.fullName}
        />
        <TextField
          label="Email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          defaultValue={err?.values?.email}
          error={err?.fields?.email}
        />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          hint="At least 8 characters."
          error={err?.fields?.password}
        />
        <SubmitButton className="w-full" pendingLabel="Creating account…">
          Create account
        </SubmitButton>
        <p className="text-xs leading-relaxed text-ink-subtle">
          By creating an account you agree to our <Link href="/terms" className="underline">terms</Link> and{" "}
          <Link href="/privacy" className="underline">privacy policy</Link>. These are drafts during early access.
        </p>
      </form>

      <p className="mt-6 border-t border-line pt-5 text-center text-sm text-ink-muted">
        Already have an account?{" "}
        <Link href={`/signin?next=${encodeURIComponent(next)}`} className="font-medium text-accent hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
