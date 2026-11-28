-- Phase 4: AI conversation engine.
-- Requires 20261128150000_tasks_and_messages.sql to be applied first.

-- What SwaDe has learned about the task so far (merged across turns, in code).
alter table public.tasks
  add column requirements jsonb,
  add column requirements_complete boolean not null default false;

-- Users still cannot write these columns (no grant); only the system writer.

-- ------------------------------------------------------------- AI usage log
-- One row per model call: cost tracking, per-user/per-task limits, debugging.
-- Contains no prompt or reply text (data minimisation).
create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  task_id uuid references public.tasks (id) on delete set null,
  provider text not null check (char_length(provider) <= 30),
  model text not null check (char_length(model) <= 60),
  tier text not null check (tier in ('fast', 'smart')),
  purpose text not null check (char_length(purpose) <= 40),
  outcome text not null check (outcome in ('ok', 'refusal', 'invalid_output', 'error', 'guarded')),
  error_code text check (error_code is null or char_length(error_code) <= 60),
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  cache_read_tokens integer not null default 0 check (cache_read_tokens >= 0),
  cache_write_tokens integer not null default 0 check (cache_write_tokens >= 0),
  cost_usd_micros bigint check (cost_usd_micros is null or cost_usd_micros >= 0),
  latency_ms integer check (latency_ms is null or latency_ms >= 0),
  created_at timestamptz not null default now()
);

create index ai_usage_user_created_idx on public.ai_usage (user_id, created_at desc);
create index ai_usage_task_idx on public.ai_usage (task_id);

-- Server-only table: RLS on with no policies = no access for anon/authenticated.
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;
