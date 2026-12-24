\set ON_ERROR_STOP on

begin;

create function pg_temp.expect_error(statement text, expected_state text, expected_constraint text default null)
returns void language plpgsql as $$
declare
  caught_constraint text;
begin
  execute statement;
  raise exception 'Expected SQLSTATE % for %', expected_state, statement;
exception when others then
  get stacked diagnostics caught_constraint = constraint_name;
  if sqlstate <> expected_state
      or (expected_constraint is not null and caught_constraint <> expected_constraint) then
    raise;
  end if;
end;
$$;

\ir ../seed.sql

update public.ambulances set status = 'BUSY'
where id = '20000000-0000-4000-8000-000000000001';

\ir ../seed.sql

do $$
begin
  if (select count(*) from public.provider_organizations) <> 2
      or (select count(*) from public.ambulances) <> 2
      or (select count(*) from public.ambulance_positions) <> 2
      or (select count(*) from public.hospitals) <> 1
      or (select status from public.ambulances where call_sign = 'DEMO-A1') <> 'BUSY' then
    raise exception 'Seed rerun duplicated fixtures or reset ambulance status';
  end if;
end;
$$;

insert into auth.users (id) values
  ('40000000-0000-4000-8000-000000000001'),
  ('40000000-0000-4000-8000-000000000002');

insert into public.profiles (id, display_name) values
  ('40000000-0000-4000-8000-000000000001', 'Demo User A'),
  ('40000000-0000-4000-8000-000000000002', 'Demo User B');

insert into public.provider_memberships (provider_id, profile_id, role) values
  ('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'DRIVER'),
  ('10000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', 'DISPATCHER');

insert into public.hospital_memberships (hospital_id, profile_id) values
  ('30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002');

insert into public.incidents (id, created_by, category, longitude, latitude) values
  ('50000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'DEMO', 67.0310, 24.8710),
  ('50000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', 'DEMO', 67.0810, 24.9220);

insert into public.reports (incident_id, reported_by, category, landmark, longitude, latitude)
select id, created_by, category, 'Demo pickup', longitude, latitude from public.incidents;

insert into public.incident_status_history (incident_id, changed_by, status)
select id, created_by, status from public.incidents;

select pg_temp.expect_error($sql$
  insert into public.reports (incident_id, reported_by, category, landmark, longitude, latitude)
  values ('50000000-0000-4000-8000-000000000099', '40000000-0000-4000-8000-000000000001',
          'DEMO', 'Demo pickup', 67.0310, 24.8710)
$sql$, '23503', 'reports_incident_id_fkey');

select pg_temp.expect_error($sql$
  insert into public.assignments (incident_id, provider_id, ambulance_id)
  values ('50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001',
          '20000000-0000-4000-8000-000000000002')
$sql$, '23503', 'assignments_ambulance_id_provider_id_fkey');

select pg_temp.expect_error($sql$
  insert into public.assignments (incident_id, provider_id, status)
  values ('50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'ACCEPTED')
$sql$, '23514');

insert into public.assignments (id, incident_id, provider_id, ambulance_id) values
  ('60000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001',
   '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001'),
  ('60000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000001',
   '10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002'),
  ('60000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000002',
   '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001');

update public.assignments set status = 'ACCEPTED'
where id = '60000000-0000-4000-8000-000000000001';

select pg_temp.expect_error($sql$
  update public.assignments set status = 'ACCEPTED'
  where id = '60000000-0000-4000-8000-000000000002'
$sql$, '23505', 'assignments_one_active_incident');

select pg_temp.expect_error($sql$
  update public.assignments set status = 'ACCEPTED'
  where id = '60000000-0000-4000-8000-000000000003'
$sql$, '23505', 'assignments_one_active_ambulance');

update public.assignments set status = 'COMPLETED'
where id = '60000000-0000-4000-8000-000000000001';

update public.assignments set status = 'ACCEPTED'
where id in ('60000000-0000-4000-8000-000000000002', '60000000-0000-4000-8000-000000000003');

select pg_temp.expect_error($sql$
  update public.incidents set longitude = 181 where id = '50000000-0000-4000-8000-000000000001'
$sql$, '23514');

select pg_temp.expect_error($sql$
  update public.hospitals set latitude = -91
$sql$, '23514');

select pg_temp.expect_error($sql$
  update public.ambulance_positions set longitude = 'NaN'
$sql$, '23514');

do $$
declare
  pickup extensions.geography;
  nearby uuid[];
begin
  select location into strict pickup from public.incidents
  where id = '50000000-0000-4000-8000-000000000001';

  if extensions.st_srid(pickup) <> 4326
      or extensions.st_x(pickup::extensions.geometry) <> 67.0310
      or extensions.st_y(pickup::extensions.geometry) <> 24.8710 then
    raise exception 'Pickup is not a longitude-first SRID 4326 point';
  end if;

  select array_agg(ambulance_id) into nearby
  from public.ambulance_positions
  where extensions.st_dwithin(location, pickup, 500);

  if nearby is distinct from array['20000000-0000-4000-8000-000000000001'::uuid] then
    raise exception 'Unexpected ambulances within 500 metres: %', nearby;
  end if;
end;
$$;

set local role anon;
do $$
begin
  if exists (
    select from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and has_table_privilege(c.oid, 'SELECT')
  ) then
    raise exception 'Anonymous role has read access to an application table';
  end if;
end;
$$;
reset role;

set local role authenticated;
set local request.jwt.claim.sub = '40000000-0000-4000-8000-000000000001';
do $$
begin
  if (select array_agg(id) from public.profiles)
        is distinct from array['40000000-0000-4000-8000-000000000001'::uuid]
      or (select array_agg(provider_id) from public.provider_memberships)
        is distinct from array['10000000-0000-4000-8000-000000000001'::uuid]
      or exists (select from public.hospital_memberships)
      or (select array_agg(id) from public.incidents)
        is distinct from array['50000000-0000-4000-8000-000000000001'::uuid]
      or (select array_agg(incident_id) from public.reports)
        is distinct from array['50000000-0000-4000-8000-000000000001'::uuid] then
    raise exception 'Authenticated row access is not scoped to the current user';
  end if;

  if has_table_privilege('public.profiles', 'UPDATE')
      or has_table_privilege('public.assignments', 'SELECT')
      or has_table_privilege('public.hospital_alerts', 'SELECT') then
    raise exception 'Authenticated client has unexpected privileges';
  end if;
end;
$$;
reset role;

rollback;
\echo Database checks passed.
