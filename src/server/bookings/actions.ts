"use server";

import { refresh, revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrors } from "@/domain/auth/schemas";
import {
  bookingDeclineSchema,
  cancelBookingSchema,
  chooseQuoteSchema,
  confirmBookingSchema,
  markDoneSchema,
  proposeTimeSchema,
} from "@/domain/bookings/bookings";
import { requireOnboardedUser, requireStaff } from "@/server/auth/dal";
import { systemWriter } from "@/server/system/admin-client";
import { customerOwnsBooking, providerOwnsBooking } from "./access";
import { requestBookingApproval } from "./choose";
import {
  confirmBooking,
  confirmCompletion,
  customerCancelBooking,
  declineBooking,
  markBookingDone,
  proposeNewTime,
  providerCancelBooking,
  respondToProposal,
  startBooking,
  type LifecycleResult,
  type ProviderSide,
} from "./lifecycle";

export type BookingFormState =
  | { status: "idle" }
  | { status: "error"; message?: string; fields?: Record<string, string>; values?: Record<string, string> }
  | { status: "done"; message?: string };

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};
const uuid = z.uuid();
const toState = (r: LifecycleResult, done?: string): BookingFormState =>
  r.ok ? { status: "done", message: done } : { status: "error", message: r.message };

function revalidate() {
  revalidatePath("/app", "layout");
  revalidatePath("/providers/inbox");
  revalidatePath("/ops", "layout");
  refresh();
}

// ------------------------------------------------------------ customer

/** Choose a quote: creates the booking approval (nothing is sent before the customer approves). */
export async function chooseQuoteAction(_prev: BookingFormState, fd: FormData): Promise<BookingFormState> {
  const { user } = await requireOnboardedUser("/app");
  const taskId = str(fd, "taskId");
  if (!uuid.safeParse(taskId).success) return { status: "error", message: "We couldn't find that task." };
  const raw = { quotationId: str(fd, "quotationId"), phone: str(fd, "phone"), address: str(fd, "address"), preferredTime: str(fd, "preferredTime") };
  const parsed = chooseQuoteSchema.safeParse(raw);
  if (!parsed.success) return { status: "error", fields: fieldErrors(parsed.error), values: raw };
  const r = await requestBookingApproval(user.id, taskId, parsed.data);
  revalidate();
  return r.ok ? { status: "done" } : { status: "error", message: r.message, values: raw };
}

/** Customer actions on their booking: cancel (explicit confirmation), answer a new time, confirm completion. */
export async function customerBookingAction(_prev: BookingFormState, fd: FormData): Promise<BookingFormState> {
  const { user } = await requireOnboardedUser("/app");
  const bookingId = str(fd, "bookingId");
  const op = str(fd, "op");
  if (!uuid.safeParse(bookingId).success || !(await customerOwnsBooking(bookingId))) return { status: "error", message: "Booking not found." };
  let r: LifecycleResult;
  switch (op) {
    case "cancel": {
      if (str(fd, "confirm") !== "yes") return { status: "error", message: "Tick the box to confirm you want to cancel." };
      const parsed = cancelBookingSchema.safeParse({ reason: str(fd, "reason") });
      if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };
      r = await customerCancelBooking(user.id, bookingId, parsed.data.reason);
      break;
    }
    case "accept_time":
      if (str(fd, "confirm") !== "yes") return { status: "error", message: "Tick the box to confirm the new time." };
      r = await respondToProposal(user.id, bookingId, true);
      break;
    case "keep_time":
      r = await respondToProposal(user.id, bookingId, false);
      break;
    case "complete":
      if (str(fd, "confirm") !== "yes") return { status: "error", message: "Tick the box to confirm the work is done." };
      r = await confirmCompletion(user.id, bookingId);
      break;
    default:
      return { status: "error", message: "Unknown action." };
  }
  revalidate();
  return toState(r);
}

// ------------------------------------------------------------ provider / staff

async function runProviderOp(side: ProviderSide, bookingId: string, op: string, fd: FormData): Promise<BookingFormState> {
  switch (op) {
    case "confirm": {
      const raw = { scheduledFor: str(fd, "scheduledFor"), note: str(fd, "note") };
      const parsed = confirmBookingSchema().safeParse(raw);
      if (!parsed.success) return { status: "error", fields: fieldErrors(parsed.error), values: raw };
      return toState(await confirmBooking(bookingId, side, parsed.data), "Booking confirmed. The customer has been told.");
    }
    case "decline": {
      const parsed = bookingDeclineSchema.safeParse({ reason: str(fd, "reason") });
      if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };
      return toState(await declineBooking(bookingId, side, parsed.data.reason), "Declined. The customer has been told.");
    }
    case "start":
      return toState(await startBooking(bookingId, side), "Marked as started.");
    case "done": {
      const parsed = markDoneSchema.safeParse({ finalAmount: str(fd, "finalAmount") });
      if (!parsed.success) return { status: "error", fields: fieldErrors(parsed.error) };
      return toState(await markBookingDone(bookingId, side, parsed.data.finalAmount), "Marked as done. The customer will confirm.");
    }
    case "propose": {
      const raw = { proposedFor: str(fd, "proposedFor"), note: str(fd, "note") };
      const parsed = proposeTimeSchema().safeParse(raw);
      if (!parsed.success) return { status: "error", fields: fieldErrors(parsed.error), values: raw };
      return toState(await proposeNewTime(bookingId, side, parsed.data), "New time proposed. The customer will accept it or keep the original.");
    }
    case "cancel": {
      if (str(fd, "confirm") !== "yes") return { status: "error", message: "Tick the box to confirm you want to cancel." };
      const parsed = cancelBookingSchema.safeParse({ reason: str(fd, "reason") });
      if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };
      return toState(await providerCancelBooking(bookingId, side, parsed.data.reason), "Booking cancelled. The customer has been told.");
    }
    default:
      return { status: "error", message: "Unknown action." };
  }
}

/** Provider, in their inbox: confirm with a time, decline, start, mark done, propose a new time, cancel. */
export async function providerBookingAction(_prev: BookingFormState, fd: FormData): Promise<BookingFormState> {
  const { user } = await requireOnboardedUser("/providers/inbox");
  const bookingId = str(fd, "bookingId");
  if (!uuid.safeParse(bookingId).success || !(await providerOwnsBooking(bookingId))) return { status: "error", message: "Booking not found." };
  const r = await runProviderOp({ kind: "provider", userId: user.id }, bookingId, str(fd, "op"), fd);
  revalidate();
  return r;
}

/** SwaDe team, for providers without the app: the same operations, saying how they reached the provider. */
export async function staffBookingAction(_prev: BookingFormState, fd: FormData): Promise<BookingFormState> {
  const { user } = await requireStaff("/ops/dispatch");
  const bookingId = str(fd, "bookingId");
  if (!uuid.safeParse(bookingId).success) return { status: "error", message: "Booking not found." };
  const note = str(fd, "sourceNote").trim();
  if (note.length < 5 || note.length > 500) return { status: "error", message: "Say how you reached the provider (5–500 characters)." };
  // Staff act only for providers who don't use the app; app users answer for themselves.
  const { data: b } = await systemWriter().from("bookings").select("channel").eq("id", bookingId).maybeSingle();
  if (!b || b.channel !== "assisted") return { status: "error", message: "This provider answers in their own SwaDe inbox." };
  const r = await runProviderOp({ kind: "staff", userId: user.id, note }, bookingId, str(fd, "op"), fd);
  revalidate();
  return r;
}
