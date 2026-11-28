-- Phase 6: approvals and the execution audit log.
-- Requires the Phase 3–5 migrations.
--
-- Trust model (unchanged): users READ their own rows; every write goes through
-- server code (system writer) after authentication and ownership checks.
-- The database additionally guarantees:
--   * an approval's scope (task, step, action, amount, expiry) can't change after creation,
--   * approval status only moves forward (pending → approved/declined/expired/revoked; approved → consumed/expired/revoked),
--   * an approval is consumed at most once.

-- --------------------------------------------- state machine addition
-- Declining an approval returns the task to its plan.
-- Keep in sync with TRANSITIONS in src/domain/tasks/state-machine.ts (parity test).
-- BEGIN TRANSITIONS
insert into public.task_state_transitions (from_state, to_state) values
  ('AWAITING_APPROVAL', 'PLANNED');
-- END TRANSITIONS

-- ---------------------------------------------------------- approvals
create type public.approval_status as enum ('pending', 'approved', 'declined', 'expired', 'revoked', 'consumed');

create table public.task_approvals (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  step_id uuid references public.task_steps (id) on delete set null,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- ActionKind from src/domain/approvals/risk.ts
  action text not null check (char_length(action) between 1 and 40),
  risk text not null check (risk in ('low', 'medium', 'high')),
  -- Exactly what the user is approving, in plain words (shown verbatim).
  summary text not null check (char_length(summary) between 1 and 500),
  details jsonb,
  amount_minor bigint check (amount_minor is null or amount_minor >= 0),
  currency text not null default 'INR' check (currency = 'INR'),
  status public.approval_status not null default 'pending',
  expires_at timestamptz not null,
  decided_at timestamptz,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint expiry_after_creation check (expires_at > created_at)
);

create index task_approvals_task_idx on public.task_approvals (task_id, created_at desc);
create index task_approvals_user_status_idx on public.task_approvals (user_id, status);
-- At most one open (pending) approval per step.
create unique index task_approvals_one_pending_per_step on public.task_approvals (step_id) where status = 'pending';

create or replace function public.task_approvals_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'pending' then
      raise exception 'approvals start pending' using errcode = '23514';
    end if;
    return new;
  end if;

  -- Scope is immutable.
  if new.task_id <> old.task_id or new.step_id is distinct from old.step_id or new.user_id <> old.user_id
     or new.action <> old.action or new.risk <> old.risk or new.summary <> old.summary
     or new.details is distinct from old.details or new.amount_minor is distinct from old.amount_minor
     or new.currency <> old.currency or new.expires_at <> old.expires_at or new.created_at <> old.created_at then
    raise exception 'approval scope cannot change' using errcode = '42501';
  end if;

  if new.status is distinct from old.status then
    if not (
      (old.status = 'pending' and new.status in ('approved', 'declined', 'expired', 'revoked')) or
      (old.status = 'approved' and new.status in ('consumed', 'expired', 'revoked'))
    ) then
      raise exception 'invalid approval transition % -> %', old.status, new.status using errcode = '23514';
    end if;
    if new.status = 'approved' and now() >= old.expires_at then
      raise exception 'approval has expired' using errcode = '23514';
    end if;
    if new.status in ('approved', 'declined') then
      new.decided_at := now();
    end if;
    if new.status = 'consumed' then
      new.consumed_at := now();
    end if;
  end if;
  return new;
end;
$$;

create trigger task_approvals_guard
  before insert or update on public.task_approvals
  for each row execute function public.task_approvals_guard();

create trigger task_approvals_check_owner
  before insert or update on public.task_approvals
  for each row execute function public.plan_rows_check_owner();

-- ---------------------------------------------------------- tool runs
-- Append-only audit of every execution attempt, including refusals.
create table public.tool_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  task_id uuid not null references public.tasks (id) on delete cascade,
  step_id uuid references public.task_steps (id) on delete set null,
  approval_id uuid references public.task_approvals (id) on delete set null,
  tool_id text not null check (char_length(tool_id) between 1 and 60),
  action_kind text check (action_kind is null or char_length(action_kind) <= 40),
  outcome text not null check (outcome in ('success', 'failed', 'refused')),
  reason text check (reason is null or char_length(reason) <= 120),
  duration_ms integer check (duration_ms is null or duration_ms >= 0),
  created_at timestamptz not null default now()
);

create index tool_runs_task_idx on public.tool_runs (task_id, created_at);
create index tool_runs_user_created_idx on public.tool_runs (user_id, created_at desc);

create trigger tool_runs_no_update
  before update on public.tool_runs
  for each row execute function public.task_events_append_only();

create trigger tool_runs_check_owner
  before insert on public.tool_runs
  for each row execute function public.plan_rows_check_owner();

-- ---------------------------------------------------------------- RLS
alter table public.task_approvals enable row level security;
alter table public.tool_runs enable row level security;

create policy "approvals: owner can read"
  on public.task_approvals for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "tool runs: owner can read"
  on public.tool_runs for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.task_approvals, public.tool_runs from anon, authenticated;
grant select on public.task_approvals, public.tool_runs to authenticated;
