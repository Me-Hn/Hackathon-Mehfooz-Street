begin;

create schema if not exists extensions;
create extension if not exists postgis with schema extensions;

do $$
begin
  if to_regtype('extensions.geography') is null then
    raise exception 'This migration requires PostGIS in the extensions schema';
  end if;
end;
$$;

create domain public.longitude as double precision
  check (value between -180 and 180);

create domain public.latitude as double precision
  check (value between -90 and 90);

create type public.incident_status as enum (
  'REQUESTED', 'SEARCHING', 'ASSIGNED', 'EN_ROUTE', 'PICKED_UP',
  'TO_HOSPITAL', 'ARRIVED', 'CLOSED', 'CANCELLED'
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  role text not null default 'CITIZEN' check (role in ('CITIZEN', 'MODERATOR')),
  created_at timestamptz not null default now()
);

create table public.provider_organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.provider_memberships (
  provider_id uuid not null references public.provider_organizations (id),
  profile_id uuid not null references public.profiles (id),
  role text not null check (role in ('DISPATCHER', 'DRIVER')),
  created_at timestamptz not null default now(),
  primary key (provider_id, profile_id)
);

create index provider_memberships_profile_idx on public.provider_memberships (profile_id);

create table public.ambulances (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_organizations (id),
  call_sign text not null,
  status text not null default 'AVAILABLE'
    check (status in ('AVAILABLE', 'BUSY', 'OFFLINE')),
  created_at timestamptz not null default now(),
  unique (provider_id, call_sign),
  unique (id, provider_id)
);

create table public.hospitals (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  longitude public.longitude not null,
  latitude public.latitude not null,
  location extensions.geography(point, 4326) generated always as (
    extensions.st_setsrid(extensions.st_makepoint(longitude, latitude), 4326)::extensions.geography
  ) stored,
  created_at timestamptz not null default now()
);

create table public.hospital_memberships (
  hospital_id uuid not null references public.hospitals (id),
  profile_id uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  primary key (hospital_id, profile_id)
);

create index hospital_memberships_profile_idx on public.hospital_memberships (profile_id);

create table public.incidents (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles (id),
  destination_hospital_id uuid references public.hospitals (id),
  category text not null,
  status public.incident_status not null default 'REQUESTED',
  longitude public.longitude not null,
  latitude public.latitude not null,
  location extensions.geography(point, 4326) generated always as (
    extensions.st_setsrid(extensions.st_makepoint(longitude, latitude), 4326)::extensions.geography
  ) stored,
  created_at timestamptz not null default now()
);

create index incidents_creator_time_idx on public.incidents (created_by, created_at desc);
create index incidents_time_idx on public.incidents (created_at);
create index incidents_location_idx on public.incidents using gist (location);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.incidents (id),
  reported_by uuid not null references public.profiles (id),
  idempotency_key text,
  category text not null,
  landmark text not null,
  notes text,
  longitude public.longitude not null,
  latitude public.latitude not null,
  location extensions.geography(point, 4326) generated always as (
    extensions.st_setsrid(extensions.st_makepoint(longitude, latitude), 4326)::extensions.geography
  ) stored,
  created_at timestamptz not null default now(),
  unique (reported_by, idempotency_key)
);

create index reports_incident_idx on public.reports (incident_id);
create index reports_time_idx on public.reports (created_at);
create index reports_location_idx on public.reports using gist (location);

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.incidents (id),
  provider_id uuid not null references public.provider_organizations (id),
  ambulance_id uuid,
  driver_id uuid,
  status text not null default 'PENDING' check (status in (
    'PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'COMPLETED', 'CANCELLED'
  )),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  foreign key (ambulance_id, provider_id) references public.ambulances (id, provider_id),
  foreign key (provider_id, driver_id) references public.provider_memberships (provider_id, profile_id),
  check (status not in ('ACCEPTED', 'COMPLETED') or ambulance_id is not null)
);

create index assignments_incident_idx on public.assignments (incident_id);
create index assignments_provider_status_idx on public.assignments (provider_id, status);

create unique index assignments_one_active_incident
  on public.assignments (incident_id) where status = 'ACCEPTED';

create unique index assignments_one_active_ambulance
  on public.assignments (ambulance_id) where status = 'ACCEPTED';

create table public.incident_status_history (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.incidents (id),
  changed_by uuid references public.profiles (id),
  status public.incident_status not null,
  recorded_at timestamptz not null default now()
);

create index incident_status_history_time_idx
  on public.incident_status_history (incident_id, recorded_at desc);

create table public.ambulance_positions (
  ambulance_id uuid primary key references public.ambulances (id),
  longitude public.longitude not null,
  latitude public.latitude not null,
  location extensions.geography(point, 4326) generated always as (
    extensions.st_setsrid(extensions.st_makepoint(longitude, latitude), 4326)::extensions.geography
  ) stored,
  recorded_at timestamptz not null default now()
);

create index ambulance_positions_location_idx on public.ambulance_positions using gist (location);

create table public.hospital_alerts (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.incidents (id),
  hospital_id uuid not null references public.hospitals (id),
  idempotency_key text,
  estimated_arrival_at timestamptz,
  patient_needs_summary text,
  sent_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  acknowledged_by uuid references public.profiles (id),
  readiness text not null default 'UNKNOWN'
    check (readiness in ('UNKNOWN', 'READY', 'UNAVAILABLE')),
  unique (incident_id, hospital_id, idempotency_key),
  check ((acknowledged_at is null) = (acknowledged_by is null))
);

create index hospital_alerts_inbox_idx on public.hospital_alerts (hospital_id, sent_at desc);

alter table public.profiles enable row level security;
alter table public.provider_organizations enable row level security;
alter table public.provider_memberships enable row level security;
alter table public.ambulances enable row level security;
alter table public.hospitals enable row level security;
alter table public.hospital_memberships enable row level security;
alter table public.incidents enable row level security;
alter table public.reports enable row level security;
alter table public.assignments enable row level security;
alter table public.incident_status_history enable row level security;
alter table public.ambulance_positions enable row level security;
alter table public.hospital_alerts enable row level security;

revoke all on public.profiles, public.provider_organizations, public.provider_memberships,
  public.ambulances, public.hospitals, public.hospital_memberships, public.incidents,
  public.reports, public.assignments, public.incident_status_history,
  public.ambulance_positions, public.hospital_alerts from public, anon, authenticated;

grant select, insert, update, delete on public.profiles, public.provider_organizations,
  public.provider_memberships, public.ambulances, public.hospitals,
  public.hospital_memberships, public.incidents, public.reports, public.assignments,
  public.incident_status_history, public.ambulance_positions, public.hospital_alerts to service_role;

grant select on public.profiles, public.provider_memberships, public.hospital_memberships,
  public.incidents, public.reports to authenticated;

create policy read_own_profile on public.profiles for select to authenticated
  using (id = (select auth.uid()));

create policy read_own_provider_membership on public.provider_memberships for select to authenticated
  using (profile_id = (select auth.uid()));

create policy read_own_hospital_membership on public.hospital_memberships for select to authenticated
  using (profile_id = (select auth.uid()));

create policy read_own_incident on public.incidents for select to authenticated
  using (created_by = (select auth.uid()));

create policy read_own_report on public.reports for select to authenticated
  using (reported_by = (select auth.uid()));

commit;
