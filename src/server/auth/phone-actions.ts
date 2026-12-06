"use server";

import { redirect } from "next/navigation";
import { phoneCodeSchema, phoneSignInSchema, safeNextPath } from "@/domain/auth/schemas";
import { isAccountsAvailable } from "@/lib/integrations";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type PhoneFormState =
  | { status: "idle" }
  | { status: "error"; message: string; phone?: string; step: "phone" | "code" }
  | { status: "code_sent"; phone: string; sentAt: number };

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};

/** Supabase Auth error → plain words. Never reveals whether a number has an account. */
function smsMessage(error: { code?: string; status?: number; message?: string }): string {
  const m = (error.message ?? "").toLowerCase();
  if (error.code === "phone_provider_disabled" || m.includes("unsupported phone provider") || m.includes("signups are disabled"))
    return "Sign-in by mobile number isn't switched on yet. Please use email for now.";
  if (error.code === "over_sms_send_rate_limit" || error.status === 429) return "Too many codes requested. Please wait a few minutes and try again.";
  if (error.code === "sms_send_failed" || m.includes("error sending")) return "Couldn't send the SMS. Check the number, or try again in a few minutes.";
  if (error.code === "otp_expired" || m.includes("expired") || m.includes("invalid")) return "That code is wrong or has expired. Check the latest SMS or send a new code.";
  return "Something went wrong on our side. Please try again in a moment.";
}

/** Step 1: text a 6-digit code. The account is created on first successful verification. */
export async function sendPhoneCodeAction(_prev: PhoneFormState, fd: FormData): Promise<PhoneFormState> {
  if (!isAccountsAvailable()) return { status: "error", message: "Accounts aren't available yet.", step: "phone" };
  const parsed = phoneSignInSchema.safeParse({ phone: str(fd, "phone") });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Check the number.", phone: str(fd, "phone"), step: "phone" };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({ phone: parsed.data.phone, options: { shouldCreateUser: true } });
  if (error) return { status: "error", message: smsMessage(error), phone: str(fd, "phone"), step: "phone" };
  return { status: "code_sent", phone: parsed.data.phone, sentAt: Date.now() };
}

/** Step 2: verify the code (sets the session cookies), then continue (setup first for new accounts). */
export async function verifyPhoneCodeAction(_prev: PhoneFormState, fd: FormData): Promise<PhoneFormState> {
  if (!isAccountsAvailable()) return { status: "error", message: "Accounts aren't available yet.", step: "code" };
  const parsed = phoneCodeSchema.safeParse({ phone: str(fd, "phone"), code: str(fd, "code") });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Check the code.", phone: str(fd, "phone"), step: "code" };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({ phone: parsed.data.phone, token: parsed.data.code, type: "sms" });
  if (error) return { status: "error", message: smsMessage(error), phone: parsed.data.phone, step: "code" };
  redirect(safeNextPath(str(fd, "next"), "/app"));
}

/** Resend uses the same send path (Supabase applies its own resend interval). */
export async function resendPhoneCodeAction(phone: string): Promise<{ ok: boolean; message?: string }> {
  if (!/^\+91[6-9]\d{9}$/.test(phone)) return { ok: false, message: "Start again with your mobile number." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({ phone, options: { shouldCreateUser: true } });
  return error ? { ok: false, message: smsMessage(error) } : { ok: true };
}
