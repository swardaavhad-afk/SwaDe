-- Phase 2: profiles and user preferences.
-- Apply via Supabase CLI (`supabase db push`) or paste into Dashboard → SQL Editor.

-- ---------------------------------------------------------------- enums
create type public.user_role as enum ('customer', 'operator', 'admin', 'provider');
create type public.preferred_language as enum ('en', 'hi');

-- --------------------------------------------------- updated_at helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ------------------------------------------------------------- profiles
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text check (full_name is null or char_length(full_name) between 1 and 120),
  phone text check (phone is null or phone ~ '^\+?[0-9]{10,15}$'),
  preferred_language public.preferred_language not null default 'en',
  role public.user_role not null default 'customer',
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------- user_preferences
create table public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  location_label text check (location_label is null or char_length(location_label) <= 200),
  city text check (city is null or char_length(city) <= 80),
  -- Coarse coordinates, stored only with explicit consent (location_consented_at).
  latitude double precision check (latitude is null or latitude between -90 and 90),
  longitude double precision check (longitude is null or longitude between -180 and 180),
  location_consented_at timestamptz,
  allow_medium_risk_without_prompt boolean not null default false,
  memory_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint coords_require_consent check (
    (latitude is null and longitude is null) or location_consented_at is not null
  )
);

create trigger user_preferences_set_updated_at
  before update on public.user_preferences
  for each row execute function public.set_updated_at();

-- ------------------------------------------- create rows on user sign-up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), 120), '')
  );
  insert into public.user_preferences (user_id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -------------------------------------------------------------- RLS
alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;

create policy "profiles: owner can read"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

create policy "profiles: owner can update"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "preferences: owner can read"
  on public.user_preferences for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "preferences: owner can update"
  on public.user_preferences for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- No insert/delete policies: rows are created by the trigger and removed by
-- the auth.users cascade.

-- ---------------------------------------- column-level write protection
-- Users may edit their own profile fields but never their role or timestamps.
revoke all on public.profiles from anon, authenticated;
revoke all on public.user_preferences from anon, authenticated;

grant select on public.profiles to authenticated;
grant update (full_name, phone, preferred_language, onboarded_at) on public.profiles to authenticated;

grant select on public.user_preferences to authenticated;
grant update (
  location_label, city, latitude, longitude, location_consented_at,
  allow_medium_risk_without_prompt, memory_enabled
) on public.user_preferences to authenticated;
