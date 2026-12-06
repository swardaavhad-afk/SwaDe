"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { FormAlert, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import {
  magicLinkAction,
  signInAction,
  type AuthFormState,
} from "@/server/auth/actions";
import { CheckEmail } from "./check-email";
import { PhoneSignInForm } from "./phone-signin-form";

const idle: AuthFormState = { status: "idle" };

/**
 * `next` and `linkError` come from the server page (not useSearchParams), so the
 * form is server-rendered and works before JavaScript loads (slow phones).
 */
export function SignInForm({
  next,
  linkError,
  phoneEnabled = false,
}: {
  next: string;
  linkError: boolean;
  phoneEnabled?: boolean;
}) {
  const [mode, setMode] = useState<"password" | "link">("password");
  const [method, setMethod] = useState<"phone" | "email">(
    phoneEnabled ? "phone" : "email",
  );
  const [pwState, pwAction] = useActionState(signInAction, idle);
  const [linkState, linkAction] = useActionState(magicLinkAction, idle);

  if (linkState.status === "check_email")
    return <CheckEmail email={linkState.email} purpose="signin" />;

  const state = mode === "password" ? pwState : linkState;
  const err = state.status === "error" ? state : null;

  return (
    <div className="rounded-[1.5rem] bg-surface p-6 ring-1 ring-line sm:p-8">
      <h1 className="font-display text-4xl text-ink">Welcome back.</h1>
      <p className="mt-2 text-ink-muted">Sign in to continue with SwaDe.</p>

      {phoneEnabled ? (
        <div
          role="tablist"
          aria-label="Sign-in method"
          className="mt-6 grid grid-cols-2 gap-1 rounded-full bg-paper p-1 ring-1 ring-line"
        >
          {(["phone", "email"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={method === m}
              onClick={() => setMethod(m)}
              className={`rounded-full px-3 py-2 text-sm font-medium transition ${method === m ? "bg-accent text-white shadow" : "text-ink-muted hover:text-ink"}`}
            >
              {m === "phone" ? "Mobile number" : "Email"}
            </button>
          ))}
        </div>
      ) : null}

      {method === "phone" ? (
        <div className="mt-6">
          <PhoneSignInForm next={next} />
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {linkError ? (
            <FormAlert>
              That sign-in link has expired or was already used. Please request
              a new one.
            </FormAlert>
          ) : null}
          {err?.message ? <FormAlert>{err.message}</FormAlert> : null}

          <form
            action={mode === "password" ? pwAction : linkAction}
            className="space-y-4"
            noValidate
          >
            <input type="hidden" name="next" value={next} />
            <TextField
              label="Email"
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              defaultValue={err?.values?.email}
              error={err?.fields?.email}
            />
            {mode === "password" ? (
              <TextField
                label="Password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                error={err?.fields?.password}
              />
            ) : null}
            <SubmitButton
              className="w-full"
              pendingLabel={
                mode === "password" ? "Signing in…" : "Sending link…"
              }
            >
              {mode === "password" ? "Sign in" : "Email me a sign-in link"}
            </SubmitButton>
          </form>

          <button
            type="button"
            onClick={() =>
              setMode((m) => (m === "password" ? "link" : "password"))
            }
            className="w-full text-center text-sm text-accent underline-offset-4 hover:underline"
          >
            {mode === "password"
              ? "Email me a sign-in link instead"
              : "Use my password instead"}
          </button>
        </div>
      )}

      <p className="mt-6 border-t border-line pt-5 text-center text-sm text-ink-muted">
        New to SwaDe?{" "}
        <Link
          href={`/signup?next=${encodeURIComponent(next)}`}
          className="font-medium text-accent hover:underline"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}
