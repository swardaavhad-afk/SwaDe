import { Badge, type BadgeTone } from "@/components/ui/badge";
import { TASK_STATE_LABELS, type TaskState } from "@/domain/tasks/states";

const TONES: Record<TaskState, BadgeTone> = {
  CREATED: "neutral",
  UNDERSTANDING: "neutral",
  NEEDS_INFORMATION: "amber",
  PLANNED: "accent",
  DISCOVERY: "accent",
  OPTIONS_READY: "accent",
  AWAITING_APPROVAL: "amber",
  APPROVED: "accent",
  EXECUTING: "accent",
  WAITING_FOR_PROVIDER: "amber",
  CONFIRMED: "accent",
  IN_PROGRESS: "accent",
  COMPLETED: "accent",
  CANCELLED: "neutral",
  FAILED: "danger",
  REQUIRES_HUMAN: "amber",
  UNSUPPORTED: "neutral",
};

export function stateTone(state: TaskState): BadgeTone {
  return TONES[state];
}

export function StateBadge({ state, className }: { state: TaskState; className?: string }) {
  return (
    <Badge tone={TONES[state]} className={className}>
      {TASK_STATE_LABELS[state]}
    </Badge>
  );
}

const DOT: Record<BadgeTone, string> = {
  neutral: "bg-ink-subtle/50",
  accent: "bg-accent",
  amber: "bg-amber",
  danger: "bg-danger",
};

export function StateDot({ state }: { state: TaskState }) {
  return <span aria-hidden className={`inline-block size-2 shrink-0 rounded-full ${DOT[TONES[state]]}`} />;
}
