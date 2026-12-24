\set ON_ERROR_STOP on
begin;
\ir ../seed.sql

insert into auth.users (id) values
  ('40000000-0000-4000-8000-000000000001'), ('40000000-0000-4000-8000-000000000002'),
  ('40000000-0000-4000-8000-000000000003');
insert into public.profiles (id, display_name) select id, 'Demo Tracking User' from auth.users;
insert into public.provider_memberships (provider_id, profile_id, role) values
  ('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', 'DISPATCHER');

set local role service_role;
do $$
declare
  citizen uuid := '40000000-0000-4000-8000-000000000001';
  dispatcher uuid := '40000000-0000-4000-8000-000000000002';
  stranger uuid := '40000000-0000-4000-8000-000000000003';
  vehicle uuid := '20000000-0000-4000-8000-000000000001';
  incident uuid;
  offer uuid;
  session_id uuid;
  update_result jsonb;
  route jsonb := '{"source":"FIXTURE","points":[[67.03,24.87],[67.04,24.88]],"durationSeconds":null}';
begin
  incident := (public.create_emergency_report(citizen, 'tracking', 'MEDICAL', 67.04, 24.88, 'Demo gate', null)->>'incidentId')::uuid;
  perform public.dispatch_step(citizen, incident, null, 'START', null, array[vehicle], 45);
  select id into strict offer from public.assignments where incident_id = incident and status = 'PENDING';
  perform public.dispatch_step(dispatcher, incident, offer, 'ACCEPT', null, array[]::uuid[], 45);
  if public.tracking_snapshot(citizen, incident)->>'positionState' <> 'NO_POSITION' then
    raise exception 'Seeded position was reported as active tracking';
  end if;
  begin
    perform public.tracking_snapshot(stranger, incident);
    raise exception 'Unrelated user read tracking data';
  exception when sqlstate 'PT403' then null;
  end;
  begin
    perform public.tracking_start(citizen, incident, 'PICKUP', null, route);
    raise exception 'Citizen started the simulator';
  exception when sqlstate 'PT403' then null;
  end;

  session_id := (public.tracking_start(dispatcher, incident, 'PICKUP', null, route)->>'id')::uuid;
  update_result := public.tracking_tick(session_id, 0, 67.03, 24.87, false);
  if update_result->>'changed' <> 'true'
      or public.tracking_snapshot(citizen, incident)->>'positionState' <> 'SIMULATED' then
    raise exception 'First durable tracking position was missing';
  end if;
  if public.tracking_tick(session_id, 0, 67.10, 24.91, false)->>'changed' <> 'false' then
    raise exception 'Repeated tick overwrote a durable position';
  end if;
  update public.ambulance_positions set recorded_at = '2000-01-01Z' where ambulance_id = vehicle;
  update public.tracking_sessions set position_at = '2000-01-01Z' where id = session_id;
  if public.tracking_snapshot(citizen, incident)->>'positionState' <> 'STALE' then
    raise exception 'Old position was not marked stale';
  end if;
  perform public.tracking_stop(dispatcher, incident);
  if public.tracking_tick(session_id, 1, 67.04, 24.88, true)->>'active' <> 'false' then
    raise exception 'Stopped simulator accepted another update';
  end if;
end;
$$;
reset role;
rollback;
\echo Tracking database checks passed.
