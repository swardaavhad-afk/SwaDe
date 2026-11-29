-- Phase 13 (lite, pulled forward): in-app notifications.
-- Providers weren't told about new quote requests or bookings, and customers
-- had to reopen a task to see replies. Each notification is a short line with
-- a link, written by the server for one recipient. No email/SMS/push yet.
--
-- Rules enforced here, not only in app code:
-- - recipients read only their own notifications;
-- - the only change a recipient can make is marking one read (read_at);
-- - content is server-written (no user inserts), and bounded in size;
-- - provider-facing text never includes customer identity (enforced in app
--   code by what the server writes; there is no customer data in this table
--   besides the recipient's own).

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Where it came from (for filtering and the icon), e.g. quote_request, quote_received, booking_confirmed.
  kind text not null check (char_length(kind) between 1 and 40),
  title text not null check (char_length(title) between 1 and 140),
  body text check (body is null or char_length(body) <= 400),
  -- In-app path only (no external links).
  link text check (link is null or (link ~ '^/[A-Za-z0-9/_?=&.-]*$' and char_length(link) <= 200)),
  task_id uuid references public.tasks (id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

-- Recipients may only set read_at (once), nothing else.
create or replace function public.notifications_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id <> old.user_id or new.kind <> old.kind or new.title <> old.title or new.body is distinct from old.body
     or new.link is distinct from old.link or new.task_id is distinct from old.task_id or new.created_at <> old.created_at then
    raise exception 'a notification can''t change' using errcode = '42501';
  end if;
  if old.read_at is not null and new.read_at is distinct from old.read_at then
    raise exception 'already read' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger notifications_guard
  before update on public.notifications
  for each row execute function public.notifications_guard();

alter table public.notifications enable row level security;

create policy "users read their own notifications" on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));
create policy "users mark their own notifications read" on public.notifications
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.notifications from anon, authenticated;
grant select (id, kind, title, body, link, task_id, read_at, created_at) on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
-- Inserts: server only (system writer).
