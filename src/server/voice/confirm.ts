import "server-only";
import { createHash } from "node:crypto";

/**
 * A confirmation token binds the user's "yes" to the exact pending action they
 * were shown: its id and the state that defines it (summary and expiry for an
 * approval; status and times for a booking). If anything changed since — the
 * approval was decided or expired, the booking moved on, a new time was
 * proposed — the token no longer matches and the server refuses. Replays fail
 * too, because a decided approval / changed booking produces a different token.
 * It's a binding, not a secret: authorisation is still the user's session.
 */
export function confirmToken(...parts: (string | number | null | undefined)[]): string {
  return createHash("sha256")
    .update(parts.map((p) => (p === null || p === undefined ? "" : String(p))).join("|"))
    .digest("base64url")
    .slice(0, 32);
}

export function approvalToken(a: { id: string; summary: string; expires_at: string; status: string }): string {
  return confirmToken("approval", a.id, a.status, a.summary, a.expires_at);
}

export function bookingToken(action: "cancel_booking" | "accept_time", b: { id: string; status: string; scheduled_for: string | null; proposed_for: string | null }): string {
  return confirmToken(action, b.id, b.status, b.scheduled_for, b.proposed_for);
}
