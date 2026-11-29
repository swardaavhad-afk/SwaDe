-- Phase 10: human operations, trust, disputes and escalation.
-- Customers and providers report problems with a task or booking (work not
-- done, incomplete or poor work, no-shows, delays, cancellations, pricing,
-- conduct, safety). The SwaDe team triages them in /ops/issues: assignment,
-- severity, status, escalation, messages to the parties, internal notes and a
-- resolution with a stated outcome. Everything is audited.
--
-- SwaDe doesn't move money: outcomes record what was agreed or decided; they
-- never issue refunds, penalties or payments.
--
-- Rules enforced here, not only in app code:
-- - the reporter is the task's customer or the booked provider's owner (or staff);
-- - one open issue per booking per reporting side; scope is immutable;
-- - status only follows the issue state machine; resolving needs an outcome and a note;
-- - messages, events and evidence are append-only; internal notes and
--   staff-only events/evidence are never readable by customers or providers;
-- - providers never see the customer's id (column grants) and customers never
--   see staff ids;
-- - evidence files live in a private bucket with no client policies: they're
--   served only through short-lived signed URLs created by the server after an
--   authorisation check.

create type public.issue_category as enum (
  'work_not_done', 'incomplete_work', 'poor_quality', 'provider_no_show', 'customer_no_show',
  'delay', 'cancellation', 'pricing', 'conduct', 'safety', 'other'
);
create type public.issue_severity as enum ('low', 'normal', 'high', 'urgent');
create type public.issue_status as enum (
  'open', 'under_review', 'awaiting_customer', 'awaiting_provider', 'escalated', 'resolved', 'closed'
);
create type public.issue_outcome as enum (
  'resolved_by_agreement', 'provider_to_return', 'no_fault_found', 'not_substantiated',
  'customer_withdrew', 'referred_to_authorities', 'other'
);

create table public.issues (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  booking_id uuid references public.bookings (id) on delete set null,
  -- The task's customer (for RLS; not granted to anyone).
  customer_user_id uuid not null references auth.users (id) on delete cascade,
  -- The booked provider, if any (snapshot; provider read access).
  provider_id uuid references public.providers (id) on delete set null,
  provider_name text check (provider_name is null or char_length(provider_name) between 1 and 120),
  reporter_user_id uuid references auth.users (id) on delete set null,
  reporter_role text not null check (reporter_role in ('customer', 'provider', 'staff')),
  category public.issue_category not null,
  severity public.issue_severity not null default 'normal',
  status public.issue_status not null default 'open',
  summary text not null check (char_length(summary) between 5 and 140),
  description text not null check (char_length(description) between 10 and 2000),
  assigned_to uuid references auth.users (id) on delete set null,
  sla_due_at timestamptz not null,
  first_response_at timestamptz,
  escalated_at timestamptz,
  resolved_at timestamptz,
  closed_at timestamptz,
  outcome public.issue_outcome,
  resolution_note text check (resolution_note is null or char_length(resolution_note) between 10 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint resolved_has_outcome check (status not in ('resolved', 'closed') or (outcome is not null and resolution_note is not null))
);
create index issues_task_idx on public.issues (task_id, created_at desc);
create index issues_provider_idx on public.issues (provider_id, created_at desc);
create index issues_queue_idx on public.issues (status, sla_due_at) where status not in ('resolved', 'closed');
-- One open issue per booking per reporting side (no duplicate reports).
create unique index issues_one_open_per_booking_side on public.issues (booking_id, reporter_role)
  where booking_id is not null and status not in ('resolved', 'closed');

create or replace function public.issues_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  t_owner uuid;
  b public.bookings;
begin
  if tg_op = 'INSERT' then
    select user_id into t_owner from public.tasks where id = new.task_id;
    if t_owner is null or t_owner <> new.customer_user_id then
      raise exception 'issue customer must be the task owner' using errcode = '42501';
    end if;
    if new.booking_id is not null then
      select * into b from public.bookings where id = new.booking_id;
      if b.id is null or b.task_id <> new.task_id or b.provider_id is distinct from new.provider_id then
        raise exception 'issue booking must belong to the task' using errcode = '42501';
      end if;
    end if;
    if new.reporter_role = 'customer' and new.reporter_user_id is distinct from new.customer_user_id then
      raise exception 'only the task owner reports as the customer' using errcode = '42501';
    end if;
    if new.reporter_role = 'provider' and new.booking_id is null then
      raise exception 'a provider reports about a booking' using errcode = '23514';
    end if;
    if new.reporter_role = 'provider' and not exists (
      select 1 from public.providers p where p.id = new.provider_id and p.owner_user_id = new.reporter_user_id
    ) then
      raise exception 'only the booked provider reports as the provider' using errcode = '42501';
    end if;
    if new.status <> 'open' or new.outcome is not null or new.assigned_to is not null then
      raise exception 'issues start open and unassigned' using errcode = '23514';
    end if;
    return new;
  end if;

  -- UPDATE: scope is immutable (links may only be erased).
  if new.task_id <> old.task_id or new.customer_user_id <> old.customer_user_id or new.reporter_role <> old.reporter_role
     or new.category <> old.category or new.summary <> old.summary or new.description <> old.description
     or new.created_at <> old.created_at or new.provider_name is distinct from old.provider_name
     or (new.booking_id is distinct from old.booking_id and new.booking_id is not null)
     or (new.provider_id is distinct from old.provider_id and new.provider_id is not null)
     or (new.reporter_user_id is distinct from old.reporter_user_id and new.reporter_user_id is not null) then
    raise exception 'an issue''s scope can''t change' using errcode = '42501';
  end if;

  if new.status <> old.status then
    if not (
      (old.status = 'open' and new.status in ('under_review', 'awaiting_customer', 'awaiting_provider', 'escalated', 'resolved', 'closed'))
      or (old.status in ('under_review', 'awaiting_customer', 'awaiting_provider')
          and new.status in ('under_review', 'awaiting_customer', 'awaiting_provider', 'escalated', 'resolved', 'closed'))
      or (old.status = 'escalated' and new.status in ('under_review', 'awaiting_customer', 'awaiting_provider', 'resolved'))
      or (old.status = 'resolved' and new.status in ('closed', 'under_review'))
    ) then
      raise exception 'invalid issue status change: % -> %', old.status, new.status using errcode = '23514';
    end if;
    if new.status = 'escalated' then new.escalated_at := now(); end if;
    if new.status = 'resolved' then new.resolved_at := now(); end if;
    if new.status = 'closed' then new.closed_at := now(); end if;
    -- Reopened: the earlier resolution no longer stands.
    if old.status = 'resolved' and new.status = 'under_review' then
      new.outcome := null;
      new.resolution_note := null;
      new.resolved_at := null;
    end if;
  elsif old.status = 'closed' then
    if new.severity <> old.severity or (new.assigned_to is distinct from old.assigned_to and new.assigned_to is not null)
       or new.outcome is distinct from old.outcome or new.resolution_note is distinct from old.resolution_note then
      raise exception 'a closed issue can''t change' using errcode = '23514';
    end if;
  end if;
  if new.first_response_at is distinct from old.first_response_at and old.first_response_at is not null then
    raise exception 'first response time is set once' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger issues_guard
  before insert or update on public.issues
  for each row execute function public.issues_guard();

-- ------------------------------------------------------------ timeline
create table public.issue_messages (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.issues (id) on delete cascade,
  author_user_id uuid references auth.users (id) on delete set null,
  author_role text not null check (author_role in ('customer', 'provider', 'staff', 'system')),
  -- parties: customer, provider and staff; internal: staff only.
  visibility text not null check (visibility in ('parties', 'internal')),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  constraint internal_is_staff check (visibility <> 'internal' or author_role = 'staff')
);
create index issue_messages_issue_idx on public.issue_messages (issue_id, created_at);

-- Audit trail of every action (staff actions included). public = shown on the parties' timeline.
create table public.issue_events (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.issues (id) on delete cascade,
  actor_user_id uuid references auth.users (id) on delete set null,
  actor_role text not null check (actor_role in ('customer', 'provider', 'staff', 'system')),
  type text not null check (char_length(type) between 1 and 40),
  public boolean not null default false,
  data jsonb,
  created_at timestamptz not null default now()
);
create index issue_events_issue_idx on public.issue_events (issue_id, created_at);

create table public.issue_evidence (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.issues (id) on delete cascade,
  uploaded_by uuid references auth.users (id) on delete set null,
  uploader_role text not null check (uploader_role in ('customer', 'provider', 'staff')),
  -- parties: both parties and staff; staff: the SwaDe team only.
  visibility text not null check (visibility in ('parties', 'staff')),
  storage_path text not null unique check (storage_path ~ '^issues/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'),
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null check (size_bytes between 1 and 3145728),
  note text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now()
);
create index issue_evidence_issue_idx on public.issue_evidence (issue_id, created_at);

-- Append-only (the only allowed update is erasing the author link on account deletion).
create or replace function public.issue_rows_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    -- Deletes happen only via the issue's cascade.
    if exists (select 1 from public.issues where id = old.issue_id) then
      raise exception 'issue history is append-only' using errcode = '42501';
    end if;
    return old;
  end if;
  if (to_jsonb(new) - 'author_user_id' - 'actor_user_id' - 'uploaded_by') <> (to_jsonb(old) - 'author_user_id' - 'actor_user_id' - 'uploaded_by')
     or coalesce(to_jsonb(new) ->> 'author_user_id', to_jsonb(new) ->> 'actor_user_id', to_jsonb(new) ->> 'uploaded_by') is not null then
    raise exception 'issue history is append-only' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger issue_messages_append_only before update or delete on public.issue_messages
  for each row execute function public.issue_rows_append_only();
create trigger issue_events_append_only before update or delete on public.issue_events
  for each row execute function public.issue_rows_append_only();
create trigger issue_evidence_append_only before update or delete on public.issue_evidence
  for each row execute function public.issue_rows_append_only();

-- ------------------------------------------------------------ RLS
alter table public.issues enable row level security;
alter table public.issue_messages enable row level security;
alter table public.issue_events enable row level security;
alter table public.issue_evidence enable row level security;

-- Is the signed-in user a party (customer or booked provider) to this issue?
create or replace function public.is_issue_party(p_issue uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.issues i
    where i.id = p_issue
      and (i.customer_user_id = auth.uid()
           or i.provider_id in (select id from public.providers where owner_user_id = auth.uid()))
  );
$$;
revoke all on function public.is_issue_party(uuid) from public, anon;
grant execute on function public.is_issue_party(uuid) to authenticated;

create policy "customers read their issues" on public.issues
  for select to authenticated using (customer_user_id = (select auth.uid()));
create policy "providers read issues about their bookings" on public.issues
  for select to authenticated using (provider_id in (select public.my_provider_ids()));

create policy "parties read party messages" on public.issue_messages
  for select to authenticated using (visibility = 'parties' and public.is_issue_party(issue_id));
create policy "parties read public events" on public.issue_events
  for select to authenticated using (public and public.is_issue_party(issue_id));
create policy "parties read shared evidence" on public.issue_evidence
  for select to authenticated using (visibility = 'parties' and public.is_issue_party(issue_id));

revoke all on public.issues, public.issue_messages, public.issue_events, public.issue_evidence from anon, authenticated;
-- No customer id, reporter id or assignee for anyone (staff read through the server).
grant select (id, task_id, booking_id, provider_id, provider_name, reporter_role, category, severity, status, summary, description,
  sla_due_at, first_response_at, escalated_at, resolved_at, closed_at, outcome, resolution_note, created_at, updated_at)
  on public.issues to authenticated;
grant select (id, issue_id, author_role, visibility, body, created_at) on public.issue_messages to authenticated;
grant select (id, issue_id, actor_role, type, public, data, created_at) on public.issue_events to authenticated;
grant select (id, issue_id, uploader_role, visibility, content_type, size_bytes, note, created_at) on public.issue_evidence to authenticated;
-- Writes: server only (system writer, after the DAL checked the customer / provider / staff member).

-- ------------------------------------------------------------ evidence storage
-- Private bucket, no storage.objects policies: only the service role (server)
-- can read or write; clients get short-lived signed URLs after authorisation.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('issue-evidence', 'issue-evidence', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
