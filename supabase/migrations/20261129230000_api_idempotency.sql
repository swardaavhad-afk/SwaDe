-- Phase 12: native API idempotency.
-- The Android app retries on flaky networks. A retried request that creates
-- something (e.g. a voice request that starts a task) must not create it twice.
-- Each mutating API call carries a client-generated key; the server records
-- the first response under (user, key) and replays it for retries.
--
-- Server-only table: RLS on with no policies, no grants to clients. Rows are
-- short-lived (cleared after 24 h by the server) and hold only the API's own
-- response summary (ids, status text), never audio or raw transcripts.

create table public.api_idempotency (
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null check (key ~ '^[A-Za-z0-9-]{8,64}$'),
  endpoint text not null check (char_length(endpoint) between 1 and 80),
  status text not null default 'pending' check (status in ('pending', 'done')),
  response jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);
create index api_idempotency_created_idx on public.api_idempotency (created_at);

alter table public.api_idempotency enable row level security;
revoke all on public.api_idempotency from anon, authenticated;
-- No policies: only the server (system writer) reads and writes it.
