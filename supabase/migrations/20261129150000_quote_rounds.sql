-- Phase 8 (8.8): ask more providers.
-- After a round of quote requests has finished (every request answered,
-- declined or timed out), the customer can start another round: a new plan
-- version with a fresh search, a new shortlist and a new approval. Providers
-- already asked can't be asked again (unique (task_id, provider_id) already
-- exists), and one task can be sent to at most 15 providers in total.

-- --------------------------------------------- state machine addition
-- Keep in sync with TRANSITIONS in src/domain/tasks/state-machine.ts (parity test).
-- Only the customer may take these (checked in the server's state machine).
-- BEGIN TRANSITIONS
insert into public.task_state_transitions (from_state, to_state) values
  ('WAITING_FOR_PROVIDER', 'PLANNED'),
  ('OPTIONS_READY', 'PLANNED');
-- END TRANSITIONS

-- --------------------------------------------- per-task dispatch cap
-- Keep in sync with MAX_PROVIDERS_PER_TASK in src/domain/quotes/quotes.ts.
-- A row-level BEFORE trigger sees rows inserted earlier in the same statement,
-- so a multi-row dispatch is counted row by row. The advisory lock serialises
-- concurrent dispatches for the same task (until the transaction ends).
create or replace function public.quote_requests_cap()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  n integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.task_id::text, 0));
  select count(*) into n from public.quote_requests where task_id = new.task_id;
  if n >= 15 then
    raise exception 'this task has already been sent to the most providers allowed' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger quote_requests_cap
  before insert on public.quote_requests
  for each row execute function public.quote_requests_cap();
