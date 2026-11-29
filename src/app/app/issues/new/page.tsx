import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ReportForm } from "@/components/issues/report-form";
import { reportContext } from "@/server/issues/queries";

export const metadata: Metadata = { title: "Report a problem", robots: { index: false } };

export default function NewIssuePage({ searchParams }: PageProps<"/app/issues/new">) {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-8">
      <h1 className="text-lg font-semibold tracking-[-0.01em] text-ink">Report a problem</h1>
      <Suspense fallback={<div className="mt-6 h-64 animate-pulse rounded-2xl bg-surface-muted" />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : null);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Body({ searchParams }: { searchParams: PageProps<"/app/issues/new">["searchParams"] }) {
  const sp = await searchParams;
  const as = one(sp.as) === "provider" ? "provider" : "customer";
  const taskId = one(sp.task);
  const bookingId = one(sp.booking);
  if ((taskId && !UUID.test(taskId)) || (bookingId && !UUID.test(bookingId))) notFound();
  const ctx = await reportContext(as, taskId, bookingId);
  if (!ctx) notFound();
  if (ctx.existingId) {
    return (
      <p className="mt-4 rounded-2xl bg-surface p-5 text-sm text-ink-muted ring-1 ring-line">
        You already have an open report about this booking.{" "}
        <Link href={`/app/issues/${ctx.existingId}`} className="font-medium text-accent hover:underline">
          Add to it
        </Link>
        .
      </p>
    );
  }
  if (!ctx.windowOpen) {
    return (
      <p className="mt-4 rounded-2xl bg-surface p-5 text-sm text-ink-muted ring-1 ring-line">
        This booking was completed more than 14 days ago, so it can&apos;t be reported here. Please contact SwaDe directly.
      </p>
    );
  }
  return (
    <>
      <p className="mt-1 text-sm text-ink-muted">About: {ctx.title}</p>
      <div className="mt-6 rounded-[1.25rem] bg-surface p-5 ring-1 ring-line sm:p-6">
        <ReportForm
          as={as}
          taskId={ctx.taskId}
          bookingId={ctx.bookingId}
          categories={ctx.categories}
          otherParty={ctx.bookingId ? (as === "customer" ? "the provider" : "the customer") : null}
        />
      </div>
    </>
  );
}
