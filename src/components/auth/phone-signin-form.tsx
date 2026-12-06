"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { FormAlert, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { resendPhoneCodeAction, sendPhoneCodeAction, verifyPhoneCodeAction, type PhoneFormState } from "@/server/auth/phone-actions";

const idle: PhoneFormState = { status: "idle" };

function pretty(e164: string) {
  const d = e164.replace(/^\+91/, "");
  return d.length === 10 ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : e164;
}

/**
 * Mobile sign-in (Supabase Phone Auth): number → 6-digit SMS code → signed in.
 * New numbers get an account on first verification; setup comes next.
 */
export function PhoneSignInForm({ next }: { next: string }) {
  const [sendState, sendAction] = useActionState(sendPhoneCodeAction, idle);
  const [verifyState, verifyAction] = useActionState(verifyPhoneCodeAction, idle);
  // Which send result the user chose to edit (back to the number step).
  const [editingAfter, setEditingAfter] = useState<number | null>(null);
  const sent = sendState.status === "code_sent" && sendState.sentAt !== editingAfter ? sendState : null;

  if (!sent) {
    const err = sendState.status === "error" ? sendState : null;
    return (
      <form action={sendAction} className="space-y-4" noValidate>
        {err ? <FormAlert>{err.message}</FormAlert> : null}
        <div className="flex items-end gap-2">
          <span className="mb-[1px] inline-flex h-11 items-center rounded-xl bg-paper px-3 text-sm font-medium text-ink ring-1 ring-line-strong">🇮🇳 +91</span>
          <div className="flex-1">
            <TextField label="Mobile number" name="phone" type="tel" autoComplete="tel-national" inputMode="tel" required defaultValue={err?.phone} />
          </div>
        </div>
        <p className="text-xs text-ink-subtle">We&apos;ll text you a 6-digit code. New here? Your account is created after you verify. Indian numbers only for now.</p>
        <SubmitButton className="w-full" pendingLabel="Sending code…">
          Send code
        </SubmitButton>
      </form>
    );
  }

  const phone = sent.phone;
  const err = verifyState.status === "error" ? verifyState : null;
  return (
    <form action={verifyAction} className="space-y-4" noValidate>
      <input type="hidden" name="phone" value={phone} />
      <input type="hidden" name="next" value={next} />
      <p className="text-sm text-ink-muted">
        Enter the 6-digit code we texted to <strong className="text-ink">{pretty(phone)}</strong>.
      </p>
      {err ? <FormAlert>{err.message}</FormAlert> : null}
      <TextField label="Code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="\d{6}" required />
      <SubmitButton className="w-full" pendingLabel="Verifying…">
        Verify and continue
      </SubmitButton>
      <div className="flex items-center justify-between text-sm">
        <button type="button" onClick={() => setEditingAfter(sent.sentAt)} className="text-accent hover:underline">
          Change number
        </button>
        <Resend key={sent.sentAt} phone={phone} />
      </div>
    </form>
  );
}

/** Resend with a 30-second countdown (remounted for each new code). */
function Resend({ phone }: { phone: string }) {
  const [wait, setWait] = useState(30);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  return (
    <span className="text-right">
      <button
        type="button"
        disabled={wait > 0 || pending}
        onClick={() =>
          start(async () => {
            const r = await resendPhoneCodeAction(phone);
            setMsg(r.ok ? "New code sent." : (r.message ?? "Couldn't resend."));
            if (r.ok) setWait(30);
          })
        }
        className="text-accent hover:underline disabled:text-ink-subtle disabled:no-underline"
      >
        {wait > 0 ? `Resend in ${wait}s` : pending ? "Sending…" : "Resend code"}
      </button>
      {msg ? (
        <span className="block text-xs text-ink-subtle" role="status">
          {msg}
        </span>
      ) : null}
    </span>
  );
}
