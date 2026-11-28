-- Phase 7: multi-category service catalog + provider directory.
-- Pilot area: Amrutdham, Nashik, Maharashtra. Pilot catalog: 12 local-service categories.
--
-- Catalog is DATA: categories, subcategories, and category-specific request
-- fields live here, so new services/areas need no code. The rule-based
-- classifier keeps keywords in code (src/domain/intents/catalog.ts); a unit
-- test keeps ids and labels identical to the seed below.
--
-- Lawful acquisition only: every provider record carries its source, a note on
-- that source, and the time the provider consented to be listed and contacted.
-- No scraped data. Nothing about a provider is invented.
--
-- Privacy: customers read only LISTED providers and only non-contact columns.
-- Provider locations are NEVER readable by customers: nearby search goes through
-- search_nearby_providers(), which returns rounded distance and a ~1 km
-- approximate position only. Task service locations are deleted when a task closes.
-- Availability: "available now" only with an explicit, expiring confirmation.
-- Verification: no verification process exists yet (Phase 14) → 'verified' refused.

-- Geospatial: PostGIS (bundled with Supabase). Points are geography(Point, 4326).
create extension if not exists postgis with schema extensions;

create type public.listing_status as enum ('pending', 'listed', 'unlisted', 'rejected');
create type public.verification_status as enum ('unverified', 'submitted', 'under_review', 'verified', 'rejected', 'suspended');
create type public.provider_source as enum ('operator_onboarding', 'self_registration', 'partnership', 'permitted_source');
create type public.demand_status as enum ('open', 'recruiting', 'fulfilled', 'closed');

-- ------------------------------------------------------------- catalog
create table public.service_categories (
  id text primary key check (id ~ '^[a-z_]{2,40}$'),
  label text not null check (char_length(label) between 2 and 80),
  description text check (description is null or char_length(description) <= 300),
  -- Category-specific request fields: [{key,label,type:text|number|select,options?,min?,max?}]
  request_fields jsonb not null default '[]' check (jsonb_typeof(request_fields) = 'array'),
  active boolean not null default true,
  sort integer not null default 100,
  created_at timestamptz not null default now()
);

-- BEGIN CATEGORIES (keep ids/labels in sync with SERVICE_CATEGORIES; parity test)
insert into public.service_categories (id, label, description, sort, active, request_fields) values
  ('plumbing', 'Plumbing', 'Leaks, taps and fittings, drains, toilets, water tanks', 10, true,
    '[{"key":"issue","label":"What''s the problem?","type":"select","options":["Leak","Blocked drain","Tap or fitting","Toilet or flush","Water tank","New installation","Other"]}]'),
  ('electrical', 'Electrical', 'Wiring, switchboards, fans and lights, inverters', 20, true,
    '[{"key":"issue","label":"What do you need?","type":"select","options":["Fault or short circuit","Fan or light installation","Switchboard or socket","Wiring","Inverter","Other"]}]'),
  ('ac_repair', 'AC servicing and repair', 'Servicing, gas refill, installation and repair', 30, true,
    '[{"key":"ac_type","label":"AC type","type":"select","options":["Split","Window","Cassette","Not sure"]},{"key":"units","label":"Number of AC units","type":"number","min":1,"max":20}]'),
  ('appliance_repair', 'Appliance repair', 'Washing machines, refrigerators, microwaves, geysers, chimneys', 40, true,
    '[{"key":"appliance","label":"Appliance","type":"select","options":["Washing machine","Refrigerator","Microwave","Geyser","Chimney","Television","Other"]},{"key":"brand","label":"Brand","type":"text"}]'),
  ('carpentry', 'Carpentry', 'Furniture repair, doors, wardrobes, modular work', 50, true,
    '[{"key":"work","label":"Type of work","type":"select","options":["Repair","New furniture","Door or window","Modular kitchen or wardrobe","Other"]}]'),
  ('painting', 'Painting', 'Interior and exterior painting, waterproofing', 60, true,
    '[{"key":"where","label":"Where","type":"select","options":["Interior","Exterior","Both"]},{"key":"area_sqft","label":"Approximate area (sq ft)","type":"number","min":10,"max":100000}]'),
  ('cleaning', 'Home cleaning', 'Deep cleaning, kitchen, bathroom, sofa cleaning', 70, true,
    '[{"key":"home_size","label":"Home size","type":"select","options":["1 RK","1 BHK","2 BHK","3 BHK","4 BHK or larger"]},{"key":"cleaning_type","label":"Cleaning type","type":"select","options":["Full home deep clean","Kitchen","Bathroom","Sofa or carpet","Other"]}]'),
  ('pest_control', 'Pest control', 'Cockroaches, termites, bed bugs, rodents, mosquitoes', 80, true,
    '[{"key":"pest","label":"Pest","type":"select","options":["Cockroaches","Termites","Bed bugs","Rodents","Mosquitoes","General","Other"]},{"key":"home_size","label":"Home size","type":"select","options":["1 RK","1 BHK","2 BHK","3 BHK","4 BHK or larger"]}]'),
  ('ro_service', 'RO and water purifier servicing', 'Servicing, filter replacement, installation', 90, true,
    '[{"key":"brand","label":"Purifier brand","type":"text"},{"key":"need","label":"What do you need?","type":"select","options":["Servicing","Filter replacement","Repair","Installation","Other"]}]'),
  ('cctv', 'CCTV installation and maintenance', 'New installations, repairs and maintenance', 100, true,
    '[{"key":"need","label":"What do you need?","type":"select","options":["New installation","Repair","Maintenance","Other"]},{"key":"cameras","label":"Number of cameras","type":"number","min":1,"max":64}]'),
  ('moving', 'Movers and packers', 'Home and office shifting', 110, true,
    '[{"key":"home_size","label":"Home size","type":"select","options":["1 RK","1 BHK","2 BHK","3 BHK","4 BHK or larger","Office"]},{"key":"distance","label":"Move type","type":"select","options":["Within Nashik","To another city"]}]'),
  ('gardening', 'Gardening and related home services', 'Garden care, lawns, plant maintenance', 120, true,
    '[{"key":"garden","label":"Space","type":"select","options":["Balcony or terrace","Small garden","Large garden","Society or campus"]}]'),
  ('car_service', 'Car service', null, 900, false, '[]'),
  ('tutoring', 'Tutoring', null, 910, false, '[]'),
  ('pickup_delivery', 'Pickup & delivery', null, 920, false, '[]'),
  ('event_services', 'Events', null, 930, false, '[]');
-- END CATEGORIES

create table public.service_subcategories (
  id uuid primary key default gen_random_uuid(),
  category_id text not null references public.service_categories (id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9-]{2,60}$'),
  label text not null check (char_length(label) between 2 and 80),
  active boolean not null default true,
  sort integer not null default 100,
  unique (category_id, slug)
);

insert into public.service_subcategories (category_id, slug, label, sort) values
  ('plumbing', 'leak-repair', 'Leak repair', 10), ('plumbing', 'taps-fittings', 'Taps and fittings', 20),
  ('plumbing', 'drain-cleaning', 'Drain cleaning', 30), ('plumbing', 'water-tank', 'Water tank', 40),
  ('electrical', 'repairs', 'Repairs and faults', 10), ('electrical', 'installation', 'Fans, lights and fixtures', 20),
  ('electrical', 'wiring', 'Wiring', 30), ('electrical', 'inverter', 'Inverter and battery', 40),
  ('ac_repair', 'servicing', 'Servicing', 10), ('ac_repair', 'gas-refill', 'Gas refill', 20),
  ('ac_repair', 'installation', 'Installation', 30), ('ac_repair', 'repair', 'Repair', 40),
  ('appliance_repair', 'washing-machine', 'Washing machine', 10), ('appliance_repair', 'refrigerator', 'Refrigerator', 20),
  ('appliance_repair', 'microwave', 'Microwave', 30), ('appliance_repair', 'geyser', 'Geyser', 40),
  ('carpentry', 'repair', 'Furniture repair', 10), ('carpentry', 'new-furniture', 'New furniture', 20),
  ('painting', 'interior', 'Interior painting', 10), ('painting', 'exterior', 'Exterior painting', 20),
  ('painting', 'waterproofing', 'Waterproofing', 30),
  ('cleaning', 'deep-cleaning', 'Deep cleaning', 10), ('cleaning', 'kitchen-bathroom', 'Kitchen and bathroom', 20),
  ('cleaning', 'sofa-carpet', 'Sofa and carpet', 30),
  ('pest_control', 'general', 'General pest control', 10), ('pest_control', 'termite', 'Termite treatment', 20),
  ('ro_service', 'servicing', 'Servicing and filters', 10), ('ro_service', 'installation', 'Installation', 20),
  ('cctv', 'installation', 'Installation', 10), ('cctv', 'maintenance', 'Maintenance and repair', 20),
  ('moving', 'local', 'Local shifting', 10), ('moving', 'intercity', 'Intercity shifting', 20),
  ('gardening', 'maintenance', 'Garden maintenance', 10), ('gardening', 'landscaping', 'Landscaping', 20);

-- ------------------------------------------------------------ service areas
create table public.service_areas (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'),
  locality text not null check (char_length(locality) between 2 and 80),
  city text not null check (char_length(city) between 2 and 80),
  state text not null check (char_length(state) between 2 and 80),
  country text not null default 'India',
  -- Approximate reference point and radius for the locality (used for area-based
  -- coverage and the "choose an area" location fallback). Not an official boundary.
  center_lat numeric(8, 5) check (center_lat is null or center_lat between -90 and 90),
  center_lng numeric(8, 5) check (center_lng is null or center_lng between -180 and 180),
  center extensions.geography(Point, 4326) generated always as (extensions.st_setsrid(extensions.st_makepoint(center_lng::double precision, center_lat::double precision), 4326)::extensions.geography) stored,
  radius_km numeric(5, 2) not null default 2 check (radius_km between 0.2 and 50),
  center_source text check (center_source is null or char_length(center_source) <= 200),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (locality, city, state),
  constraint center_complete check ((center_lat is null) = (center_lng is null))
);
create index service_areas_center_gix on public.service_areas using gist (center);

-- Reference point from OpenStreetMap Nominatim (a residential building in Amrutdham,
-- Panchavati, Nashik 422003), looked up 2026-11-28. Data © OpenStreetMap contributors, ODbL 1.0.
insert into public.service_areas (slug, locality, city, state, center_lat, center_lng, radius_km, center_source)
values ('nashik-amrutdham', 'Amrutdham', 'Nashik', 'Maharashtra', 20.02401, 73.82069, 2,
  'Approximate: OpenStreetMap Nominatim reference point in Amrutdham (ODbL)');

-- ---------------------------------------------------------------- providers
create table public.providers (
  id uuid primary key default gen_random_uuid(),
  business_name text not null check (char_length(business_name) between 2 and 120),
  description text check (description is null or char_length(description) <= 600),
  -- Provider-stated profile details (shown labelled as provider-stated, never verified):
  languages text[] not null default '{}' check (cardinality(languages) <= 8),
  years_in_business smallint check (years_in_business is null or years_in_business between 0 and 80),
  working_hours text check (working_hours is null or char_length(working_hours) <= 200),
  -- Proximity (private: never granted to customers):
  base_lat numeric(8, 5) check (base_lat is null or base_lat between -90 and 90),
  base_lng numeric(8, 5) check (base_lng is null or base_lng between -180 and 180),
  base_location extensions.geography(Point, 4326) generated always as (extensions.st_setsrid(extensions.st_makepoint(base_lng::double precision, base_lat::double precision), 4326)::extensions.geography) stored,
  service_radius_km numeric(5, 2) not null default 5 check (service_radius_km between 0.5 and 50),
  -- Availability: provider-stated scheduling + explicit, expiring "available now" confirmation.
  accepts_scheduling boolean not null default false,
  available_until timestamptz,
  availability_confirmed_at timestamptz,
  availability_confirmed_by text check (availability_confirmed_by is null or availability_confirmed_by in ('provider', 'staff')),
  -- Private (not granted to customers):
  contact_name text check (contact_name is null or char_length(contact_name) <= 120),
  phone text not null check (phone ~ '^\+91[6-9][0-9]{9}$'),
  email text check (email is null or char_length(email) <= 254),
  source public.provider_source not null,
  source_note text not null check (char_length(source_note) between 5 and 500),
  consent_at timestamptz not null,
  owner_user_id uuid references auth.users (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  -- Status:
  listing_status public.listing_status not null default 'pending',
  verification_status public.verification_status not null default 'unverified',
  listed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint no_verified_without_process check (verification_status in ('unverified', 'submitted')),
  constraint base_complete check ((base_lat is null) = (base_lng is null)),
  constraint listed_has_timestamp check (listing_status <> 'listed' or listed_at is not null)
);

create index providers_listing_idx on public.providers (listing_status);
create index providers_base_location_gix on public.providers using gist (base_location);

-- "Available now" must be an explicit, short-lived confirmation (max 8 hours ahead).
create or replace function public.providers_availability_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.available_until is distinct from old.available_until or tg_op = 'INSERT' then
    if new.available_until is not null then
      if new.available_until > now() + interval '8 hours' then
        raise exception 'available_until can be at most 8 hours ahead' using errcode = '23514';
      end if;
      if new.availability_confirmed_by is null then
        raise exception 'availability must record who confirmed it' using errcode = '23514';
      end if;
      new.availability_confirmed_at := now();
    else
      new.availability_confirmed_at := null;
      new.availability_confirmed_by := null;
    end if;
  end if;
  -- An unlisted provider is never "available now".
  if new.listing_status <> 'listed' then
    new.available_until := null;
    new.availability_confirmed_at := null;
    new.availability_confirmed_by := null;
  end if;
  return new;
end;
$$;

create trigger providers_availability_guard
  before insert or update on public.providers
  for each row execute function public.providers_availability_guard();
create unique index providers_phone_unique on public.providers (phone);
create unique index providers_owner_unique on public.providers (owner_user_id) where owner_user_id is not null;

create trigger providers_set_updated_at
  before update on public.providers
  for each row execute function public.set_updated_at();

create table public.provider_services (
  provider_id uuid not null references public.providers (id) on delete cascade,
  category_id text not null references public.service_categories (id) on delete restrict,
  -- What the provider says they charge/offer, shown labelled as provider-stated.
  details text check (details is null or char_length(details) <= 400),
  primary key (provider_id, category_id)
);
create index provider_services_category_idx on public.provider_services (category_id);

create table public.provider_subcategories (
  provider_id uuid not null references public.providers (id) on delete cascade,
  subcategory_id uuid not null references public.service_subcategories (id) on delete cascade,
  primary key (provider_id, subcategory_id)
);

create table public.provider_areas (
  provider_id uuid not null references public.providers (id) on delete cascade,
  area_id uuid not null references public.service_areas (id) on delete restrict,
  primary key (provider_id, area_id)
);
create index provider_areas_area_idx on public.provider_areas (area_id);

create table public.provider_events (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.providers (id) on delete cascade,
  actor_user_id uuid references auth.users (id) on delete set null,
  actor_role text not null check (actor_role in ('operator', 'admin', 'provider', 'system')),
  type text not null check (char_length(type) between 1 and 60),
  data jsonb,
  created_at timestamptz not null default now()
);
create index provider_events_provider_idx on public.provider_events (provider_id, created_at);

create trigger provider_events_no_update
  before update on public.provider_events
  for each row execute function public.task_events_append_only();

-- ---------------------------------------------- tasks: category details + service location
alter table public.tasks
  add column category_details jsonb check (category_details is null or jsonb_typeof(category_details) = 'object'),
  -- Where the service is needed (rounded ~100 m before storage; consented).
  add column service_lat numeric(7, 3) check (service_lat is null or service_lat between -90 and 90),
  add column service_lng numeric(7, 3) check (service_lng is null or service_lng between -180 and 180),
  add column location_source text check (location_source is null or location_source in ('device', 'map_pin', 'area')),
  add column search_radius_km numeric(5, 2) check (search_radius_km is null or search_radius_km between 1 and 50),
  add constraint service_point_complete check ((service_lat is null) = (service_lng is null));

-- Data minimisation: forget the service location once the task is closed.
create or replace function public.tasks_forget_location_on_close()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.closed_at is not null and old.closed_at is null then
    new.service_lat := null;
    new.service_lng := null;
    new.location_source := null;
  end if;
  return new;
end;
$$;

create trigger tasks_forget_location_on_close
  before update on public.tasks
  for each row execute function public.tasks_forget_location_on_close();

-- --------------------------------------------- unmet demand (provider acquisition)
-- A customer asked SwaDe to find providers where none are listed. Staff use
-- this to recruit providers (with consent). One request per task.
create table public.service_demand (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  task_id uuid references public.tasks (id) on delete cascade,
  category_id text references public.service_categories (id) on delete set null,
  area_text text not null check (char_length(area_text) between 1 and 200),
  area_id uuid references public.service_areas (id) on delete set null,
  status public.demand_status not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (task_id)
);
create index service_demand_category_idx on public.service_demand (category_id, status);

create trigger service_demand_set_updated_at
  before update on public.service_demand
  for each row execute function public.set_updated_at();

create trigger service_demand_check_owner
  before insert on public.service_demand
  for each row when (new.task_id is not null)
  execute function public.plan_rows_check_owner();

-- --------------------------------------------------------------------- RLS
alter table public.service_categories enable row level security;
alter table public.service_subcategories enable row level security;
alter table public.service_areas enable row level security;
alter table public.providers enable row level security;
alter table public.provider_services enable row level security;
alter table public.provider_subcategories enable row level security;
alter table public.provider_areas enable row level security;
alter table public.provider_events enable row level security;
alter table public.service_demand enable row level security;

create policy "categories: readable" on public.service_categories for select to authenticated using (true);
create policy "subcategories: readable" on public.service_subcategories for select to authenticated using (true);
create policy "areas: readable when active" on public.service_areas for select to authenticated using (active);

create policy "providers: listed are readable"
  on public.providers for select to authenticated using (listing_status = 'listed');

create policy "provider services: of listed providers"
  on public.provider_services for select to authenticated
  using (exists (select 1 from public.providers p where p.id = provider_id and p.listing_status = 'listed'));

create policy "provider subcategories: of listed providers"
  on public.provider_subcategories for select to authenticated
  using (exists (select 1 from public.providers p where p.id = provider_id and p.listing_status = 'listed'));

create policy "provider areas: of listed providers"
  on public.provider_areas for select to authenticated
  using (exists (select 1 from public.providers p where p.id = provider_id and p.listing_status = 'listed'));

create policy "demand: owner can read"
  on public.service_demand for select to authenticated using ((select auth.uid()) = user_id);

-- provider_events: no policies → server only.

-- ------------------------------------------------------- nearby search
-- The only way customers query by location. Returns listed providers in the
-- category that are eligible for the point: within their own service radius of
-- their base location, OR serving an area whose reference point covers it.
-- Never returns provider coordinates: distance rounded to 0.1 km and position
-- rounded to 2 decimals (~1 km).
create or replace function public.search_nearby_providers(
  p_category text,
  p_lat double precision,
  p_lng double precision,
  p_radius_km double precision
)
returns table (
  provider_id uuid,
  business_name text,
  description text,
  languages text[],
  years_in_business smallint,
  working_hours text,
  source text,
  verification_status text,
  listed_at timestamptz,
  service_details text,
  subcategories text[],
  distance_km numeric,
  approx_lat numeric,
  approx_lng numeric,
  availability text,
  available_until timestamptz,
  availability_confirmed_at timestamptz,
  availability_confirmed_by text,
  match_type text,
  area_label text
)
language sql
stable
security definer
set search_path = ''
as $$
  with pt as (
    select extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography as g,
           least(greatest(p_radius_km, 0.5), 50) * 1000 as max_m
  ),
  candidates as (
    -- Distance-based eligibility (provider has a base location).
    select p.id, extensions.st_distance(p.base_location, pt.g) as dist_m, 'distance'::text as match_type, null::text as area_label
    from public.providers p
    join public.provider_services ps on ps.provider_id = p.id and ps.category_id = p_category
    cross join pt
    where p.listing_status = 'listed'
      and p.base_location is not null
      and extensions.st_dwithin(p.base_location, pt.g, pt.max_m)
      and extensions.st_dwithin(p.base_location, pt.g, p.service_radius_km * 1000)
    union all
    -- Area-based eligibility (no base location, serves an area covering the point).
    select p.id, null::double precision, 'area', a.locality || ', ' || a.city
    from public.providers p
    join public.provider_services ps on ps.provider_id = p.id and ps.category_id = p_category
    join public.provider_areas pa on pa.provider_id = p.id
    join public.service_areas a on a.id = pa.area_id and a.active and a.center is not null
    cross join pt
    where p.listing_status = 'listed'
      and p.base_location is null
      and extensions.st_dwithin(a.center, pt.g, a.radius_km * 1000)
  ),
  best as (
    select distinct on (id) * from candidates order by id, dist_m nulls last
  )
  select
    p.id, p.business_name, p.description, p.languages, p.years_in_business, p.working_hours,
    p.source::text, p.verification_status::text, p.listed_at,
    ps.details,
    coalesce((
      select array_agg(sc.label order by sc.sort)
      from public.provider_subcategories psc
      join public.service_subcategories sc on sc.id = psc.subcategory_id and sc.category_id = p_category
      where psc.provider_id = p.id
    ), '{}'),
    case when b.dist_m is null then null else round((b.dist_m / 1000)::numeric, 1) end,
    case when p.base_location is null then null else round(extensions.st_y(p.base_location::extensions.geometry)::numeric, 2) end,
    case when p.base_location is null then null else round(extensions.st_x(p.base_location::extensions.geometry)::numeric, 2) end,
    case when p.available_until is not null and p.available_until > now() then 'available_now'
         when p.accepts_scheduling then 'scheduling'
         else 'service_area' end,
    case when p.available_until > now() then p.available_until else null end,
    case when p.available_until > now() then p.availability_confirmed_at else null end,
    case when p.available_until > now() then p.availability_confirmed_by else null end,
    b.match_type,
    b.area_label
  from best b
  join public.providers p on p.id = b.id
  join public.provider_services ps on ps.provider_id = p.id and ps.category_id = p_category
  limit 200;
$$;

revoke all on function public.search_nearby_providers(text, double precision, double precision, double precision) from public, anon;
grant execute on function public.search_nearby_providers(text, double precision, double precision, double precision) to authenticated;

revoke all on public.service_categories, public.service_subcategories, public.service_areas, public.providers,
  public.provider_services, public.provider_subcategories, public.provider_areas, public.provider_events,
  public.service_demand from anon, authenticated;

grant select on public.service_categories, public.service_subcategories, public.service_areas to authenticated;
-- Only non-contact provider columns.
grant select (id, business_name, description, languages, years_in_business, working_hours, source,
  listing_status, verification_status, listed_at, created_at) on public.providers to authenticated;
grant select on public.provider_services, public.provider_subcategories, public.provider_areas to authenticated;
grant select on public.service_demand to authenticated;
