-- Phase 3: tasks, task messages and the task event log.
-- Apply via Dashboard → SQL Editor (paste and run) or `supabase db push`.
--
-- Trust model:
--   * Users READ their own rows through RLS.
--   * Users may INSERT a task (always starts CREATED) and their OWN 'user' messages.
--   * Assistant/system messages, state changes and events are written only by
--     the server's system writer (service role) after it has authenticated the
--     user and checked ownership. Users have no UPDATE/DELETE grants.
--   * A trigger enforces the task state machine for every writer, including the
--     service role. The allowed pairs mirror src/domain/tasks/state-machine.ts
--     (a unit test checks they stay identical).

-- ---------------------------------------------------------------- enums
create type public.task_state as enum (
  'CREATED', 'UNDERSTANDING', 'NEEDS_INFORMATION', 'PLANNED', 'DISCOVERY', 'OPTIONS_READY',
  'AWAITING_APPROVAL', 'APPROVED', 'EXECUTING', 'WAITING_FOR_PROVIDER', 'CONFIRMED',
  'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'FAILED', 'REQUIRES_HUMAN', 'UNSUPPORTED'
);
create type public.message_role as enum ('user', 'assistant', 'system');
create type public.task_actor as enum ('user', 'system', 'ai', 'operator', 'provider');

-- ---------------------------------------------------- allowed transitions
create table public.task_state_transitions (
  from_state public.task_state not null,
  to_state public.task_state not null,
  primary key (from_state, to_state)
);

-- BEGIN TRANSITIONS (keep in sync with TRANSITIONS in state-machine.ts)
insert into public.task_state_transitions (from_state, to_state) values
  ('CREATED', 'UNDERSTANDING'), ('CREATED', 'CANCELLED'),
  ('UNDERSTANDING', 'NEEDS_INFORMATION'), ('UNDERSTANDING', 'PLANNED'), ('UNDERSTANDING', 'UNSUPPORTED'),
  ('UNDERSTANDING', 'REQUIRES_HUMAN'), ('UNDERSTANDING', 'FAILED'), ('UNDERSTANDING', 'CANCELLED'),
  ('NEEDS_INFORMATION', 'UNDERSTANDING'), ('NEEDS_INFORMATION', 'CANCELLED'),
  ('PLANNED', 'DISCOVERY'), ('PLANNED', 'AWAITING_APPROVAL'), ('PLANNED', 'EXECUTING'),
  ('PLANNED', 'REQUIRES_HUMAN'), ('PLANNED', 'CANCELLED'),
  ('DISCOVERY', 'OPTIONS_READY'), ('DISCOVERY', 'NEEDS_INFORMATION'), ('DISCOVERY', 'REQUIRES_HUMAN'),
  ('DISCOVERY', 'FAILED'), ('DISCOVERY', 'CANCELLED'),
  ('OPTIONS_READY', 'AWAITING_APPROVAL'), ('OPTIONS_READY', 'DISCOVERY'), ('OPTIONS_READY', 'NEEDS_INFORMATION'),
  ('OPTIONS_READY', 'CANCELLED'),
  ('AWAITING_APPROVAL', 'APPROVED'), ('AWAITING_APPROVAL', 'OPTIONS_READY'), ('AWAITING_APPROVAL', 'CANCELLED'),
  ('APPROVED', 'EXECUTING'), ('APPROVED', 'CANCELLED'),
  ('EXECUTING', 'WAITING_FOR_PROVIDER'), ('EXECUTING', 'CONFIRMED'), ('EXECUTING', 'COMPLETED'),
  ('EXECUTING', 'REQUIRES_HUMAN'), ('EXECUTING', 'FAILED'), ('EXECUTING', 'CANCELLED'),
  ('WAITING_FOR_PROVIDER', 'CONFIRMED'), ('WAITING_FOR_PROVIDER', 'OPTIONS_READY'),
  ('WAITING_FOR_PROVIDER', 'REQUIRES_HUMAN'), ('WAITING_FOR_PROVIDER', 'FAILED'), ('WAITING_FOR_PROVIDER', 'CANCELLED'),
  ('CONFIRMED', 'IN_PROGRESS'), ('CONFIRMED', 'AWAITING_APPROVAL'), ('CONFIRMED', 'REQUIRES_HUMAN'),
  ('CONFIRMED', 'CANCELLED'),
  ('IN_PROGRESS', 'COMPLETED'), ('IN_PROGRESS', 'REQUIRES_HUMAN'), ('IN_PROGRESS', 'FAILED'),
  ('REQUIRES_HUMAN', 'UNDERSTANDING'), ('REQUIRES_HUMAN', 'NEEDS_INFORMATION'), ('REQUIRES_HUMAN', 'PLANNED'),
  ('REQUIRES_HUMAN', 'DISCOVERY'), ('REQUIRES_HUMAN', 'OPTIONS_READY'), ('REQUIRES_HUMAN', 'AWAITING_APPROVAL'),
  ('REQUIRES_HUMAN', 'WAITING_FOR_PROVIDER'), ('REQUIRES_HUMAN', 'CONFIRMED'), ('REQUIRES_HUMAN', 'IN_PROGRESS'),
  ('REQUIRES_HUMAN', 'COMPLETED'), ('REQUIRES_HUMAN', 'UNSUPPORTED'), ('REQUIRES_HUMAN', 'FAILED'),
  ('REQUIRES_HUMAN', 'CANCELLED'),
  ('FAILED', 'UNDERSTANDING'), ('FAILED', 'PLANNED'), ('FAILED', 'REQUIRES_HUMAN'), ('FAILED', 'CANCELLED');
-- END TRANSITIONS

-- ------------------------------------------------------------------ tasks
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  request_text text not null check (char_length(request_text) between 1 and 1000),
  state public.task_state not null default 'CREATED',
  intent text check (intent is null or char_length(intent) <= 40),
  category text check (category is null or char_length(category) <= 40),
  -- Output of the rule-based quick read at creation (src/domain/intents/quick-classifier.ts).
  quick_read jsonb,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index tasks_user_updated_idx on public.tasks (user_id, updated_at desc);
create index tasks_user_state_idx on public.tasks (user_id, state);

create trigger tasks_set_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

-- New tasks always start CREATED with no closure, whoever inserts them.
create or replace function public.tasks_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.state := 'CREATED';
  new.closed_at := null;
  return new;
end;
$$;

create trigger tasks_before_insert
  before insert on public.tasks
  for each row execute function public.tasks_before_insert();

-- Enforce the state machine and maintain closed_at.
create or replace function public.tasks_enforce_transition()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id <> old.user_id then
    raise exception 'task owner cannot change' using errcode = '42501';
  end if;
  if new.state is distinct from old.state then
    if not exists (
      select 1 from public.task_state_transitions t
      where t.from_state = old.state and t.to_state = new.state
    ) then
      raise exception 'invalid task transition % -> %', old.state, new.state using errcode = '23514';
    end if;
    if new.state in ('COMPLETED', 'CANCELLED', 'UNSUPPORTED') then
      new.closed_at := now();
    end if;
  end if;
  return new;
end;
$$;

create trigger tasks_enforce_transition
  before update on public.tasks
  for each row execute function public.tasks_enforce_transition();

-- ---------------------------------------------------------- task messages
create table public.task_messages (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.message_role not null,
  content text not null check (char_length(content) between 1 and 4000),
  -- Structured payload for rich rendering, e.g. {"kind":"quick_read", ...}.
  metadata jsonb,
  created_at timestamptz not null default now()
);

create index task_messages_task_created_idx on public.task_messages (task_id, created_at);
create index task_messages_user_created_idx on public.task_messages (user_id, created_at desc);

-- A message's user_id must be the task owner (keeps RLS simple and correct).
create or replace function public.task_messages_check_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid;
  st public.task_state;
begin
  select user_id, state into owner, st from public.tasks where id = new.task_id;
  if owner is null or owner <> new.user_id then
    raise exception 'message owner must match task owner' using errcode = '42501';
  end if;
  if new.role = 'user' and st in ('COMPLETED', 'CANCELLED', 'UNSUPPORTED') then
    raise exception 'task is closed' using errcode = '23514';
  end if;
  update public.tasks set updated_at = now() where id = new.task_id;
  return new;
end;
$$;

create trigger task_messages_check_owner
  before insert on public.task_messages
  for each row execute function public.task_messages_check_owner();

-- ------------------------------------------------------------- task events
-- Append-only audit trail; the source for the task timeline.
create table public.task_events (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (char_length(type) between 1 and 60),
  actor public.task_actor not null,
  from_state public.task_state,
  to_state public.task_state,
  data jsonb,
  created_at timestamptz not null default now()
);

create index task_events_task_created_idx on public.task_events (task_id, created_at);

create or replace function public.task_events_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'task_events is append-only' using errcode = '42501';
end;
$$;

-- Block edits. Deletes are allowed only because account deletion cascades
-- (auth.users → tasks → task_events); users have no DELETE grant.
create trigger task_events_no_update
  before update on public.task_events
  for each row execute function public.task_events_append_only();

-- -------------------------------------------------------------------- RLS
alter table public.task_state_transitions enable row level security;
alter table public.tasks enable row level security;
alter table public.task_messages enable row level security;
alter table public.task_events enable row level security;

create policy "transitions: readable by signed-in users"
  on public.task_state_transitions for select to authenticated using (true);

create policy "tasks: owner can read"
  on public.tasks for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "tasks: owner can create"
  on public.tasks for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "messages: owner can read"
  on public.task_messages for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "messages: owner can post own user messages"
  on public.task_messages for insert to authenticated
  with check ((select auth.uid()) = user_id and role = 'user');

create policy "events: owner can read"
  on public.task_events for select to authenticated
  using ((select auth.uid()) = user_id);

-- ------------------------------------------------------------------ grants
revoke all on public.task_state_transitions, public.tasks, public.task_messages, public.task_events from anon, authenticated;

grant select on public.task_state_transitions to authenticated;
grant select on public.tasks to authenticated;
grant insert (user_id, title, request_text) on public.tasks to authenticated;
grant select on public.task_messages to authenticated;
grant insert (task_id, user_id, role, content) on public.task_messages to authenticated;
grant select on public.task_events to authenticated;
