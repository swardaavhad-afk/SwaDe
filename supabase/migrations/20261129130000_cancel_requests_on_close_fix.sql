-- Fix: closing a task didn't cancel its open quote requests.
-- The trigger was declared "after update of closed_at", but closed_at is set by
-- the BEFORE trigger that enforces state transitions, not by the UPDATE
-- statement itself (which only sets state). PostgreSQL fires column-specific
-- triggers only for columns named in the statement, so it never fired.
-- Fire on every update instead; the function itself checks closed_at.

drop trigger if exists tasks_cancel_open_requests on public.tasks;
create trigger tasks_cancel_open_requests
  after update on public.tasks
  for each row
  when (new.closed_at is not null and old.closed_at is null)
  execute function public.tasks_cancel_open_requests();

-- Fix: quotes are immutable, but recorded_by (auth.users) and provider_id
-- (providers) are "on delete set null". Deleting a staff/provider account or a
-- provider record performs an UPDATE on their quotes, which the guard refused,
-- so the deletion failed. Allow exactly those FK erasures; block everything else.
create or replace function public.quotations_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r public.quote_requests;
begin
  if tg_op = 'UPDATE' then
    if (to_jsonb(new) - 'recorded_by' - 'provider_id') = (to_jsonb(old) - 'recorded_by' - 'provider_id')
       and (new.recorded_by is not distinct from old.recorded_by or new.recorded_by is null)
       and (new.provider_id is not distinct from old.provider_id or new.provider_id is null) then
      return new; -- account / provider erasure: the quote stays, the link goes
    end if;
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

-- Fix: approval_id was "on delete restrict", which is checked immediately, even
-- in the middle of a cascade (deleting a customer's account removes both their
-- approvals and their requests; the order isn't guaranteed). "no action" is
-- checked at the end of the statement: cascades succeed, while deleting an
-- approval that requests still depend on is still refused.
alter table public.quote_requests drop constraint quote_requests_approval_id_fkey;
alter table public.quote_requests
  add constraint quote_requests_approval_id_fkey foreign key (approval_id) references public.task_approvals (id) on delete no action;
