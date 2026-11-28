-- Phase 8: quotations.
-- The customer shortlists providers and approves sending their brief
-- (task_approvals, action send_quotation_request). SwaDe then creates one
-- quote_request per approved provider: delivered to the provider's SwaDe inbox
-- (provider has an account) or queued for a SwaDe team member to contact them
-- (assisted). Providers (or staff, recording a phone call) answer with a quote
-- or a decline. Customers compare quotes. Choosing one is Phase 9 (booking).
--
-- Rules enforced here, not only in app code:
-- - a request needs an approved/consumed send_quotation_request approval for
--   the same task that names this provider;
-- - status only moves forward; no response after the request expires;
-- - quotes are immutable once submitted;
-- - providers see only requests addressed to them, without the customer's id.

create type public.quote_request_status as enum ('queued', 'sent', 'quoted', 'declined', 'cancelled');

-- Provider ids owned by the signed-in user (bypasses providers' column grants,
-- which hide owner_user_id from customers).
create or replace function public.my_provider_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.providers where owner_user_id = auth.uid();
$$;
revoke all on function public.my_provider_ids() from public, anon;
grant execute on function public.my_provider_ids() to authenticated;

create table public.quote_requests (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  provider_id uuid references public.providers (id) on delete set null,
  approval_id uuid not null references public.task_approvals (id) on delete restrict,
  -- Snapshots: what the customer approved and who it went to.
  provider_name text not null check (char_length(provider_name) between 1 and 120),
  brief text not null check (char_length(brief) between 1 and 4000),
  category_id text references public.service_categories (id) on delete set null,
  channel text not null check (channel in ('provider_inbox', 'assisted')),
  status public.quote_request_status not null default 'queued',
  sent_at timestamptz,
  sent_by uuid references auth.users (id) on delete set null,
  -- Internal (staff): how the provider was contacted. Not granted to customers or providers.
  contact_note text check (contact_note is null or char_length(contact_note) <= 500),
  responded_at timestamptz,
  decline_reason text check (decline_reason is null or char_length(decline_reason) <= 300),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (task_id, provider_id),
  constraint sent_has_time check (status = 'queued' or status = 'cancelled' or sent_at is not null),
  constraint inbox_is_sent check (channel <> 'provider_inbox' or status <> 'queued')
);
create index quote_requests_task_idx on public.quote_requests (task_id);
create index quote_requests_provider_idx on public.quote_requests (provider_id, created_at desc);
create index quote_requests_open_idx on public.quote_requests (status, created_at) where status in ('queued', 'sent');

create or replace function public.quote_requests_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  ok boolean;
begin
  if tg_op = 'INSERT' then
    -- Owner must match the task.
    if not exists (select 1 from public.tasks t where t.id = new.task_id and t.user_id = new.user_id) then
      raise exception 'request owner must match the task owner' using errcode = '42501';
    end if;
    -- An approval by this user, for this task, to send quotation requests, naming this provider.
    select exists (
      select 1 from public.task_approvals a
      where a.id = new.approval_id
        and a.task_id = new.task_id
        and a.user_id = new.user_id
        and a.action = 'send_quotation_request'
        and a.status in ('approved', 'consumed')
        and a.details -> 'providers' @> jsonb_build_array(jsonb_build_object('id', new.provider_id::text))
    ) into ok;
    if not ok then
      raise exception 'no approval covers sending this request' using errcode = '42501';
    end if;
    if new.status not in ('queued', 'sent') then
      raise exception 'requests start queued or sent' using errcode = '23514';
    end if;
    if new.status = 'sent' then
      new.sent_at := coalesce(new.sent_at, now());
    end if;
    return new;
  end if;

  -- UPDATE: scope is immutable; status only moves forward.
  if new.task_id <> old.task_id or new.user_id <> old.user_id or new.approval_id <> old.approval_id
     or new.brief <> old.brief or new.provider_name <> old.provider_name or new.channel <> old.channel
     or new.expires_at <> old.expires_at or new.created_at <> old.created_at
     or (new.provider_id is distinct from old.provider_id and new.provider_id is not null) then
    raise exception 'a quote request''s scope can''t change' using errcode = '42501';
  end if;
  if new.status <> old.status then
    if not (
      (old.status = 'queued' and new.status in ('sent', 'cancelled'))
      or (old.status = 'sent' and new.status in ('quoted', 'declined', 'cancelled'))
    ) then
      raise exception 'invalid quote request status change: % -> %', old.status, new.status using errcode = '23514';
    end if;
    if new.status = 'sent' then
      new.sent_at := now();
    end if;
    if new.status in ('quoted', 'declined') then
      if old.expires_at <= now() then
        raise exception 'this request has expired' using errcode = '23514';
      end if;
      new.responded_at := now();
    end if;
  end if;
  return new;
end;
$$;

create trigger quote_requests_guard
  before insert or update on public.quote_requests
  for each row execute function public.quote_requests_guard();

create table public.quotations (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.quote_requests (id) on delete cascade,
  task_id uuid not null references public.tasks (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  provider_id uuid references public.providers (id) on delete set null,
  provider_name text not null check (char_length(provider_name) between 1 and 120),
  price_type text not null check (price_type in ('fixed', 'estimate', 'inspection_first')),
  -- Paise. Required for fixed/estimate; for inspection_first the visit charge may be the only amount.
  amount_minor bigint check (amount_minor is null or amount_minor between 100 and 10000000000),
  visit_charge_minor bigint check (visit_charge_minor is null or visit_charge_minor between 0 and 100000000),
  scope text not null check (char_length(scope) between 3 and 1000),
  materials text check (materials is null or char_length(materials) <= 500),
  timing text check (timing is null or char_length(timing) <= 200),
  exclusions text check (exclusions is null or char_length(exclusions) <= 500),
  warranty text check (warranty is null or char_length(warranty) <= 200),
  valid_until date,
  notes text check (notes is null or char_length(notes) <= 500),
  source text not null check (source in ('provider', 'staff')),
  recorded_by uuid references auth.users (id) on delete set null,
  -- Staff-recorded quotes must say how they were obtained (internal).
  source_note text check (source_note is null or char_length(source_note) <= 500),
  created_at timestamptz not null default now(),
  constraint amount_for_priced check (price_type = 'inspection_first' or amount_minor is not null),
  constraint staff_note_required check (source <> 'staff' or char_length(coalesce(source_note, '')) >= 5)
);
create index quotations_task_idx on public.quotations (task_id);

create or replace function public.quotations_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r public.quote_requests;
begin
  if tg_op = 'UPDATE' then
    raise exception 'quotes can''t be changed after they are submitted' using errcode = '42501';
  end if;
  select * into r from public.quote_requests where id = new.request_id;
  if r.id is null or r.task_id <> new.task_id or r.user_id <> new.user_id or r.provider_id is distinct from new.provider_id then
    raise exception 'quote must match its request' using errcode = '42501';
  end if;
  if r.status <> 'sent' then
    raise exception 'only open requests can be answered' using errcode = '23514';
  end if;
  if r.expires_at <= now() then
    raise exception 'this request has expired' using errcode = '23514';
  end if;
  if new.valid_until is not null and new.valid_until < current_date then
    raise exception 'a quote can''t already be expired' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger quotations_guard
  before insert or update on public.quotations
  for each row execute function public.quotations_guard();

-- Closing a task cancels its open requests.
create or replace function public.tasks_cancel_open_requests()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.closed_at is not null and old.closed_at is null then
    update public.quote_requests set status = 'cancelled'
    where task_id = new.id and status in ('queued', 'sent');
  end if;
  return new;
end;
$$;

create trigger tasks_cancel_open_requests
  after update of closed_at on public.tasks
  for each row execute function public.tasks_cancel_open_requests();

-- ------------------------------------------------------------------ RLS
alter table public.quote_requests enable row level security;
alter table public.quotations enable row level security;

create policy "customers read their own quote requests" on public.quote_requests
  for select to authenticated using (user_id = (select auth.uid()));
create policy "providers read requests addressed to them" on public.quote_requests
  for select to authenticated using (provider_id in (select public.my_provider_ids()));

create policy "customers read quotes for their tasks" on public.quotations
  for select to authenticated using (user_id = (select auth.uid()));
create policy "providers read their own quotes" on public.quotations
  for select to authenticated using (provider_id in (select public.my_provider_ids()));

-- Column grants: no customer id, staff notes or who recorded what.
revoke all on public.quote_requests, public.quotations from anon, authenticated;
grant select (id, task_id, provider_id, provider_name, brief, category_id, channel, status, sent_at, responded_at, decline_reason,
  expires_at, created_at) on public.quote_requests to authenticated;
grant select (id, request_id, task_id, provider_id, provider_name, price_type, amount_minor, visit_charge_minor, scope, materials,
  timing, exclusions, warranty, valid_until, notes, source, created_at) on public.quotations to authenticated;
-- Writes: server only (system writer, after the DAL checked the user / provider / staff member).
