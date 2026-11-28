-- Phase 9: booking.
-- The customer chooses a quote and approves booking that provider (high risk,
-- action confirm_paid_booking). The approval's scope records the quote, the
-- price, "you pay the provider directly", and exactly which contact details
-- will be shared once the provider confirms. SwaDe then sends a booking
-- request to the provider's inbox, or queues it for a SwaDe team member
-- (assisted). The provider confirms with a visit time or declines. Only after
-- confirmation can the provider read the customer's name, phone and address.
-- Either side can cancel (free; no money moves through SwaDe). The provider
-- can propose a new time; the customer accepts or keeps the original.
-- The customer confirms completion; the provider may record the final price.
--
-- Rules enforced here, not only in app code:
-- - a booking needs an approved/consumed confirm_paid_booking approval for the
--   same task naming this quote, with the same amount and contact details;
-- - the quote belongs to the task and hasn't expired; one active booking per task;
-- - status only moves forward; no confirmation after the request expires;
-- - scope is immutable; contact details are readable by the provider only via
--   booking_contact(), only while confirmed or in progress;
-- - closing a task cancels its active booking and erases the contact details.

-- --------------------------------------------- state machine addition
-- Keep in sync with TRANSITIONS in src/domain/tasks/state-machine.ts (parity test).
-- A confirmed booking that is cancelled (by either side) returns the task to
-- its options, so the customer can choose another quote.
-- BEGIN TRANSITIONS
insert into public.task_state_transitions (from_state, to_state) values
  ('CONFIRMED', 'OPTIONS_READY');
-- END TRANSITIONS

create type public.booking_status as enum ('requested', 'confirmed', 'declined', 'cancelled', 'in_progress', 'completed');

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  quotation_id uuid not null references public.quotations (id) on delete cascade,
  provider_id uuid references public.providers (id) on delete set null,
  approval_id uuid not null references public.task_approvals (id) on delete no action,
  provider_name text not null check (char_length(provider_name) between 1 and 120),
  channel text not null check (channel in ('provider_inbox', 'assisted')),
  status public.booking_status not null default 'requested',
  -- Price snapshot from the quote (provider-stated; paid to the provider directly).
  price_type text not null check (price_type in ('fixed', 'estimate', 'inspection_first')),
  approved_amount_minor bigint check (approved_amount_minor is null or approved_amount_minor >= 0),
  visit_charge_minor bigint check (visit_charge_minor is null or visit_charge_minor >= 0),
  preferred_time text check (preferred_time is null or char_length(preferred_time) <= 200),
  -- Shared with the provider only after they confirm (see booking_contact()). Erased when the task closes.
  contact_name text check (contact_name is null or char_length(contact_name) between 1 and 120),
  contact_phone text check (contact_phone is null or contact_phone ~ '^\+?[0-9]{10,15}$'),
  service_address text check (service_address is null or char_length(service_address) between 5 and 300),
  -- Provider's answer.
  scheduled_for timestamptz,
  provider_note text check (provider_note is null or char_length(provider_note) <= 300),
  decline_reason text check (decline_reason is null or char_length(decline_reason) <= 300),
  -- A new time proposed by the provider (or staff for them), pending the customer's decision.
  proposed_for timestamptz,
  proposed_note text check (proposed_note is null or char_length(proposed_note) <= 300),
  cancelled_by text check (cancelled_by is null or cancelled_by in ('customer', 'provider', 'system')),
  cancel_reason text check (cancel_reason is null or char_length(cancel_reason) <= 300),
  -- Provider-stated final price (optional), recorded when they mark the job done.
  final_amount_minor bigint check (final_amount_minor is null or final_amount_minor between 0 and 10000000000),
  provider_done_at timestamptz,
  -- Assisted channel (internal).
  sent_by uuid references auth.users (id) on delete set null,
  contact_note text check (contact_note is null or char_length(contact_note) <= 500),
  expires_at timestamptz not null,
  confirmed_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  constraint confirmed_has_time check (status not in ('confirmed', 'in_progress') or scheduled_for is not null),
  constraint cancelled_has_actor check (status <> 'cancelled' or cancelled_by is not null)
);
create index bookings_task_idx on public.bookings (task_id, created_at desc);
create index bookings_provider_idx on public.bookings (provider_id, created_at desc);
-- One active booking per task.
create unique index bookings_one_active_per_task on public.bookings (task_id) where status in ('requested', 'confirmed', 'in_progress');

create or replace function public.bookings_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  a public.task_approvals;
  q public.quotations;
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.tasks t where t.id = new.task_id and t.user_id = new.user_id) then
      raise exception 'booking owner must match the task owner' using errcode = '42501';
    end if;
    select * into a from public.task_approvals where id = new.approval_id;
    if a.id is null or a.task_id <> new.task_id or a.user_id <> new.user_id or a.action <> 'confirm_paid_booking'
       or a.status not in ('approved', 'consumed')
       or a.details ->> 'quotation_id' is distinct from new.quotation_id::text
       or a.amount_minor is distinct from new.approved_amount_minor
       or a.details -> 'share' ->> 'phone' is distinct from new.contact_phone
       or a.details -> 'share' ->> 'address' is distinct from new.service_address
       or a.details -> 'share' ->> 'name' is distinct from new.contact_name then
      raise exception 'no approval covers this booking' using errcode = '42501';
    end if;
    select * into q from public.quotations where id = new.quotation_id;
    if q.id is null or q.task_id <> new.task_id or q.user_id <> new.user_id or q.provider_id is distinct from new.provider_id
       or q.price_type <> new.price_type or q.amount_minor is distinct from new.approved_amount_minor then
      raise exception 'booking must match its quote' using errcode = '42501';
    end if;
    if q.valid_until is not null and q.valid_until < current_date then
      raise exception 'this quote has expired' using errcode = '23514';
    end if;
    if new.status <> 'requested' then
      raise exception 'bookings start as requested' using errcode = '23514';
    end if;
    return new;
  end if;

  -- UPDATE: scope is immutable (the provider link and contact details may only be erased).
  if new.task_id <> old.task_id or new.user_id <> old.user_id or new.quotation_id <> old.quotation_id
     or new.approval_id <> old.approval_id or new.provider_name <> old.provider_name or new.channel <> old.channel
     or new.price_type <> old.price_type or new.approved_amount_minor is distinct from old.approved_amount_minor
     or new.visit_charge_minor is distinct from old.visit_charge_minor or new.preferred_time is distinct from old.preferred_time
     or new.expires_at <> old.expires_at or new.created_at <> old.created_at
     or (new.provider_id is distinct from old.provider_id and new.provider_id is not null)
     or (new.contact_name is distinct from old.contact_name and new.contact_name is not null)
     or (new.contact_phone is distinct from old.contact_phone and new.contact_phone is not null)
     or (new.service_address is distinct from old.service_address and new.service_address is not null) then
    raise exception 'a booking''s scope can''t change' using errcode = '42501';
  end if;

  if new.status <> old.status then
    if not (
      (old.status = 'requested' and new.status in ('confirmed', 'declined', 'cancelled'))
      or (old.status = 'confirmed' and new.status in ('in_progress', 'completed', 'cancelled'))
      or (old.status = 'in_progress' and new.status in ('completed', 'cancelled'))
    ) then
      raise exception 'invalid booking status change: % -> %', old.status, new.status using errcode = '23514';
    end if;
    if old.status = 'requested' and new.status in ('confirmed', 'declined') then
      if old.expires_at <= now() then
        raise exception 'this booking request has expired' using errcode = '23514';
      end if;
      new.responded_at := now();
    end if;
    if new.status = 'confirmed' then new.confirmed_at := now(); end if;
    if new.status = 'in_progress' then new.started_at := now(); end if;
    if new.status = 'completed' then new.completed_at := now(); end if;
    if new.status = 'cancelled' then new.cancelled_at := now(); end if;
    if new.status in ('declined', 'cancelled', 'completed') then
      new.proposed_for := null;
      new.proposed_note := null;
    end if;
  elsif old.status not in ('confirmed', 'in_progress')
        and (new.scheduled_for is distinct from old.scheduled_for or new.proposed_for is distinct from old.proposed_for) then
    raise exception 'only an active booking can be rescheduled' using errcode = '23514';
  end if;
  if new.proposed_for is not null and new.proposed_for <= now() then
    raise exception 'a new time must be in the future' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger bookings_guard
  before insert or update on public.bookings
  for each row execute function public.bookings_guard();

-- Closing a task: cancel its active booking, erase contact details.
create or replace function public.tasks_close_bookings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.bookings set status = 'cancelled', cancelled_by = 'customer', cancel_reason = coalesce(cancel_reason, 'Task cancelled')
  where task_id = new.id and status in ('requested', 'confirmed');
  update public.bookings set contact_name = null, contact_phone = null, service_address = null
  where task_id = new.id and (contact_name is not null or contact_phone is not null or service_address is not null);
  return new;
end;
$$;

-- Fires on every update (closed_at is set by a BEFORE trigger, see 20261129130000).
create trigger tasks_close_bookings
  after update on public.tasks
  for each row
  when (new.closed_at is not null and old.closed_at is null)
  execute function public.tasks_close_bookings();

-- The provider reads the customer's contact details only after confirming,
-- and only while the booking is active.
create or replace function public.booking_contact(p_booking uuid)
returns table (contact_name text, contact_phone text, service_address text)
language sql
stable
security definer
set search_path = ''
as $$
  select b.contact_name, b.contact_phone, b.service_address
  from public.bookings b
  where b.id = p_booking
    and b.status in ('confirmed', 'in_progress')
    and b.provider_id in (select id from public.providers where owner_user_id = auth.uid());
$$;
revoke all on function public.booking_contact(uuid) from public, anon;
grant execute on function public.booking_contact(uuid) to authenticated;

-- ------------------------------------------------------------------ RLS
alter table public.bookings enable row level security;

create policy "customers read their own bookings" on public.bookings
  for select to authenticated using (user_id = (select auth.uid()));
create policy "providers read bookings addressed to them" on public.bookings
  for select to authenticated using (provider_id in (select public.my_provider_ids()));

-- Column grants: no customer id, contact details, staff notes or who sent it.
revoke all on public.bookings from anon, authenticated;
grant select (id, task_id, quotation_id, provider_id, provider_name, channel, status, price_type, approved_amount_minor,
  visit_charge_minor, preferred_time, scheduled_for, provider_note, decline_reason, proposed_for, proposed_note, cancelled_by,
  cancel_reason, final_amount_minor, provider_done_at, expires_at, confirmed_at, started_at, completed_at, cancelled_at,
  responded_at, created_at) on public.bookings to authenticated;
-- Writes: server only (system writer, after the DAL checked the customer / provider / staff member).
