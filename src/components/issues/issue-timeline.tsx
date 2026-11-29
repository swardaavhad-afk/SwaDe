import { LocalTime } from "@/components/workspace/local-time";
import { CATEGORY_LABELS, OUTCOME_LABELS, STATUS_LABELS, type IssueCategory, type IssueOutcome, type IssueStatus } from "@/domain/issues/issues";
import { cn } from "@/lib/cn";

/**
 * One chronological timeline from messages and events. The parties' view gets
 * party-visible messages and public events only (RLS); the team's view also
 * shows internal notes and staff-only events, labelled as such.
 */

type Role = "customer" | "provider" | "staff" | "system";
export interface TimelineMessage {
  id: string;
  author_role: Role;
  body: string;
  created_at: string;
  visibility?: "parties" | "internal";
  author?: string | null;
}
export interface TimelineEvent {
  id: string;
  actor_role: Role;
  type: string;
  data: unknown;
  created_at: string;
  public?: boolean;
  actor?: string | null;
}

function who(role: Role, viewer: "customer" | "provider" | "staff", name?: string | null): string {
  if (viewer === "staff" && name) return `${name} (${role === "staff" ? "team" : role})`;
  if (role === viewer) return "You";
  if (role === "staff") return "SwaDe team";
  if (role === "system") return "SwaDe";
  return role === "customer" ? "The customer" : "The provider";
}

function eventText(e: TimelineEvent): string {
  const d = (e.data && typeof e.data === "object" ? e.data : {}) as Record<string, unknown>;
  switch (e.type) {
    case "reported":
      return `reported: ${CATEGORY_LABELS[d.category as IssueCategory] ?? "a problem"}`;
    case "status_changed":
      return `status: ${STATUS_LABELS[d.to as IssueStatus] ?? String(d.to)}`;
    case "reopened":
      return "reopened the issue";
    case "escalated":
      return "escalated the issue to a senior team member";
    case "resolved":
      return `resolved it: ${OUTCOME_LABELS[d.outcome as IssueOutcome] ?? "see the note"}`;
    case "closed":
      return "closed the issue";
    case "withdrawn":
      return "withdrew the report";
    case "evidence_added":
      return `added ${d.count ?? ""} photo${d.count === 1 ? "" : "s"}${d.visibility === "staff" ? " (SwaDe team only)" : ""}`;
    case "assigned":
      return "assigned the issue";
    case "unassigned":
      return "unassigned the issue";
    case "severity_changed":
      return `changed severity from ${String(d.from)} to ${String(d.to)}`;
    case "internal_note":
      return "added an internal note";
    case "messaged_parties":
      return "messaged both parties";
    default:
      return e.type.replace(/_/g, " ");
  }
}

export function IssueTimeline({ messages, events, viewer }: { messages: TimelineMessage[]; events: TimelineEvent[]; viewer: "customer" | "provider" | "staff" }) {
  const items = [
    ...messages.map((m) => ({ kind: "message" as const, at: m.created_at, m })),
    // Messages already show themselves; skip the audit entries that only say "a message was sent".
    ...events.filter((e) => viewer === "staff" || e.type !== "messaged_parties").map((e) => ({ kind: "event" as const, at: e.created_at, e })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  if (items.length === 0) return <p className="text-sm text-ink-muted">Nothing yet.</p>;
  return (
    <ol className="space-y-3" aria-label="Timeline">
      {items.map((it) =>
        it.kind === "message" ? (
          <li
            key={`m-${it.m.id}`}
            data-testid={it.m.visibility === "internal" ? "internal-note" : "issue-message"}
            className={cn(
              "rounded-xl p-3 text-sm ring-1",
              it.m.visibility === "internal" ? "bg-amber-soft/60 ring-amber/20" : it.m.author_role === "staff" ? "bg-accent-soft ring-accent/15" : "bg-surface ring-line",
            )}
          >
            <p className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-ink-subtle">
              <span className="font-medium text-ink">
                {who(it.m.author_role, viewer, it.m.author)}
                {it.m.visibility === "internal" ? " · internal note (team only)" : ""}
              </span>
              <LocalTime iso={it.m.created_at} />
            </p>
            <p className="mt-1 whitespace-pre-wrap text-ink">{it.m.body}</p>
          </li>
        ) : (
          <li key={`e-${it.e.id}`} className="flex flex-wrap items-baseline justify-between gap-2 px-1 text-xs text-ink-muted" data-testid="issue-event">
            <span>
              <span className="font-medium text-ink">{who(it.e.actor_role, viewer, it.e.actor)}</span> {eventText(it.e)}
              {viewer === "staff" && it.e.public === false ? <span className="ml-1 text-ink-subtle">(team only)</span> : null}
            </span>
            <LocalTime iso={it.e.created_at} />
          </li>
        ),
      )}
    </ol>
  );
}

export function EvidenceGallery({ items, viewer }: { items: { id: string; url: string | null; uploaderRole: string; visibility: string }[]; viewer: "party" | "staff" }) {
  if (items.length === 0) return null;
  return (
    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4" aria-label="Photos">
      {items.map((e) => (
        <li key={e.id} className="overflow-hidden rounded-lg ring-1 ring-line" data-testid="evidence">
          {e.url ? (
            <a href={e.url} target="_blank" rel="noopener noreferrer">
              {/* Short-lived signed URL from a private bucket: not suitable for next/image optimisation. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={e.url} alt={`Photo from the ${e.uploaderRole}`} className="aspect-square w-full object-cover" />
            </a>
          ) : (
            <div className="flex aspect-square items-center justify-center text-xs text-ink-subtle">Unavailable</div>
          )}
          <p className="px-1.5 py-1 text-[0.6875rem] text-ink-subtle">
            {e.uploaderRole}
            {viewer === "staff" && e.visibility === "staff" ? " · team only" : ""}
          </p>
        </li>
      ))}
    </ul>
  );
}
