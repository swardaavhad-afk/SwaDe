import { Clock, Info, MapPin, Users, Wallet } from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { Badge } from "@/components/ui/badge";
import { FIELD_LABELS, INTENT_LABELS, type Intent, type RequiredField } from "@/domain/intents/catalog";
import type { QuickRead } from "@/domain/intents/quick-classifier";
import type { MessageRow } from "@/server/tasks/queries";
import { LocalTime } from "./local-time";

function isQuickRead(v: unknown): v is QuickRead {
  return typeof v === "object" && v !== null && "intent" in v && "detected" in v && "missing" in v;
}

function quickReadOf(m: MessageRow): QuickRead | null {
  const meta = m.metadata;
  if (meta && typeof meta === "object" && !Array.isArray(meta) && meta.kind === "quick_read" && isQuickRead(meta.read)) {
    return meta.read;
  }
  return null;
}

export function Thread({ messages }: { messages: MessageRow[] }) {
  return (
    <ol className="space-y-6" aria-label="Conversation">
      {messages.map((m) => (
        <li key={m.id}>
          {m.role === "user" ? (
            <UserMessage m={m} />
          ) : m.role === "assistant" ? (
            <AssistantMessage m={m} />
          ) : (
            <SystemMessage m={m} />
          )}
        </li>
      ))}
    </ol>
  );
}

function UserMessage({ m }: { m: MessageRow }) {
  return (
    <div className="flex flex-col items-end">
      <div className="max-w-[85%] rounded-[1.25rem] rounded-br-md bg-ink px-4 py-3 text-[0.9375rem] leading-relaxed whitespace-pre-wrap text-paper">
        {m.content}
      </div>
      <p className="mt-1 pr-1 text-xs text-ink-subtle">
        You · <LocalTime iso={m.created_at} />
      </p>
    </div>
  );
}

function metaKind(m: MessageRow): string | null {
  const meta = m.metadata;
  return meta && typeof meta === "object" && !Array.isArray(meta) && typeof meta.kind === "string" ? meta.kind : null;
}

function AssistantMessage({ m }: { m: MessageRow }) {
  const read = quickReadOf(m);
  const isAi = metaKind(m) === "assistant_turn";
  return (
    <div className="flex gap-3">
      <LogoMark className="mt-0.5 size-7 shrink-0" />
      <div className="min-w-0 flex-1">
        {read ? (
          <QuickReadCard read={read} fallback={m.content} />
        ) : (
          <div className="text-[0.9375rem] leading-relaxed whitespace-pre-wrap text-ink">{m.content}</div>
        )}
        <p className="mt-1 text-xs text-ink-subtle">
          {isAi ? "SwaDe assistant (AI)" : "SwaDe"} · <LocalTime iso={m.created_at} />
        </p>
      </div>
    </div>
  );
}

function SystemMessage({ m }: { m: MessageRow }) {
  const kind = metaKind(m);
  if (kind === "ai_error" || kind === "ai_limit") {
    return (
      <p role="status" className="mx-auto max-w-md rounded-xl bg-amber-soft px-4 py-2.5 text-center text-sm text-amber">
        {m.content}
      </p>
    );
  }
  return (
    <p className="mx-auto max-w-md text-center text-sm text-ink-subtle">
      {m.content} · <LocalTime iso={m.created_at} />
    </p>
  );
}

const fmtInr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

function QuickReadCard({ read, fallback }: { read: QuickRead; fallback: string }) {
  if (read.intent === "unsupported") {
    return <div className="text-[0.9375rem] leading-relaxed whitespace-pre-wrap text-ink">{fallback}</div>;
  }
  const chips = [
    read.detected.timing && { icon: Clock, label: read.detected.timing },
    read.detected.location && { icon: MapPin, label: read.detected.location },
    read.detected.budgetInr && { icon: Wallet, label: `Up to ${fmtInr(read.detected.budgetInr)}` },
    read.detected.quantity && {
      icon: Users,
      label: `${read.detected.quantity} ${read.intent === "get_quotations" ? "quotations" : "options"}`,
    },
  ].filter(Boolean) as { icon: typeof Clock; label: string }[];

  return (
    <div className="rounded-[1.25rem] bg-surface p-5 ring-1 ring-line">
      <p className="text-[0.9375rem] text-ink">
        I&apos;ve saved your request. It looks like{" "}
        <span className="font-semibold">{INTENT_LABELS[read.intent as Intent]}</span>
        {read.category ? (
          <>
            {" "}
            for <span className="font-semibold">{read.category.label}</span>
          </>
        ) : null}
        .
      </p>
      {chips.length ? (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Details noted">
          {chips.map((c) => (
            <li key={c.label}>
              <Badge tone="accent" className="py-1 text-sm">
                <c.icon className="size-3.5" aria-hidden /> {c.label}
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
      {read.missing.length ? (
        <div className="mt-4">
          <p className="text-sm font-medium text-ink">To get started, SwaDe will need:</p>
          <ul className="mt-1.5 space-y-1">
            {read.missing.map((f) => (
              <li key={f} className="flex items-center gap-2 text-sm text-ink-muted">
                <span className="size-1.5 rounded-full bg-amber" aria-hidden /> {FIELD_LABELS[f as RequiredField]}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-ink-muted">
            Add them with <span className="font-medium text-ink">Add the missing details</span> on this task.
          </p>
        </div>
      ) : null}
      <p className="mt-4 flex items-start gap-1.5 border-t border-line pt-3 text-xs text-ink-subtle">
        <Info className="mt-px size-3.5 shrink-0" aria-hidden />
        Quick read by rules, not AI. Nothing has been sent to any provider.
      </p>
    </div>
  );
}
