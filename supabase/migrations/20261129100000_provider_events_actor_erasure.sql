-- provider_events is append-only, but actor_user_id is "on delete set null":
-- deleting a staff member's or provider's account performs an UPDATE on their
-- events, which the generic append-only trigger refused, so the account could
-- not be deleted at all. Allow exactly that change (actor_user_id -> null,
-- nothing else) and keep every other update blocked.

create or replace function public.provider_events_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.actor_user_id is not null
     and new.actor_user_id is null
     and (to_jsonb(new) - 'actor_user_id') = (to_jsonb(old) - 'actor_user_id') then
    return new; -- account erasure: the event stays, the link to the person goes
  end if;
  raise exception 'provider events are append-only' using errcode = '42501';
end;
$$;

drop trigger if exists provider_events_no_update on public.provider_events;
create trigger provider_events_no_update
  before update on public.provider_events
  for each row execute function public.provider_events_append_only();
