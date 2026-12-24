\set ON_ERROR_STOP on
begin;
\ir ../seed.sql

insert into auth.users (id) values
  ('40000000-0000-4000-8000-000000000001'), ('40000000-0000-4000-8000-000000000002'),
  ('40000000-0000-4000-8000-000000000003'), ('40000000-0000-4000-8000-000000000004');
insert into public.profiles (id, display_name) select id, 'Demo Handoff User' from auth.users;
insert into public.provider_memberships (provider_id, profile_id, role) values
  ('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', 'DISPATCHER');
insert into public.hospitals (id, name, longitude, latitude)
values ('30000000-0000-4000-8000-000000000002', 'Demo Hospital B', 67.0600, 24.8900);
insert into public.hospital_memberships (hospital_id, profile_id) values
  ('30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000003'),
  ('30000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000004');

set local role service_role;
do $$
declare
  citizen uuid := '40000000-0000-4000-8000-000000000001';
  dispatcher uuid := '40000000-0000-4000-8000-000000000002';
  staff_a uuid := '40000000-0000-4000-8000-000000000003';
  staff_b uuid := '40000000-0000-4000-8000-000000000004';
  hospital_a uuid := '30000000-0000-4000-8000-000000000001';
  hospital_b uuid := '30000000-0000-4000-8000-000000000002';
  vehicle uuid := '20000000-0000-4000-8000-000000000001';
  incident uuid;
  offer uuid;
  alert uuid;
  retry jsonb;
  ack jsonb;
begin
  incident := (public.create_emergency_report(citizen, 'handoff', 'MEDICAL', 67.04, 24.88, 'Demo gate', null)->>'incidentId')::uuid;
  perform public.dispatch_step(citizen, incident, null, 'START', null, array[vehicle], 45);
  select id into strict offer from public.assignments where incident_id = incident and status = 'PENDING';
  perform public.dispatch_step(dispatcher, incident, offer, 'ACCEPT', null, array[]::uuid[], 45);
  perform public.dispatch_status(dispatcher, incident, 'EN_ROUTE');
  begin
    perform public.handoff_select(dispatcher, incident, hospital_a, 'a', null, null);
    raise exception 'Handoff was created before pickup';
  exception when sqlstate 'PT409' then null;
  end;
  perform public.dispatch_status(dispatcher, incident, 'PICKED_UP');
  alert := (public.handoff_select(dispatcher, incident, hospital_a, 'a', null, 'Fictional handoff')->>'alertId')::uuid;
  retry := public.handoff_select(dispatcher, incident, hospital_a, 'a', null, 'Fictional handoff');
  if retry->>'alertId' is distinct from alert::text or retry->>'replayed' <> 'true'
      or jsonb_array_length(public.hospital_inbox(staff_a, hospital_a)) <> 1
      or jsonb_array_length(public.hospital_inbox(staff_b, hospital_b)) <> 0
      or public.handoff_dispatch_view(dispatcher, incident)->>'readiness' <> 'UNKNOWN'
      or public.handoff_dispatch_view(dispatcher, incident)->>'estimatedArrivalAt' is not null then
    raise exception 'Hospital routing, replay or unknown readiness and ETA are incorrect';
  end if;
  begin
    perform public.hospital_inbox(staff_b, hospital_a);
    raise exception 'Wrong hospital read an alert inbox';
  exception when sqlstate 'PT403' then null;
  end;
  begin
    perform public.handoff_ack(staff_b, hospital_b, alert, 'READY');
    raise exception 'Wrong hospital acknowledged an alert';
  exception when sqlstate 'PT403' then null;
  end;
  ack := public.handoff_ack(staff_a, hospital_a, alert, null);
  if ack->>'readiness' <> 'UNKNOWN' or ack->>'acknowledgedAt' is null then
    raise exception 'Acknowledgment incorrectly established readiness';
  end if;
  perform public.handoff_ack(staff_a, hospital_a, alert, 'UNAVAILABLE');
  if public.handoff_dispatch_view(dispatcher, incident)->>'readiness' <> 'UNAVAILABLE' then
    raise exception 'Dispatcher did not see the hospital response';
  end if;
  perform public.handoff_select(dispatcher, incident, hospital_b, 'b', null, null);
  if not exists (select from public.hospital_alerts where id = alert and superseded_at is not null)
      or (public.tracking_context(dispatcher, incident)->>'destination')::uuid is distinct from hospital_b then
    raise exception 'Reroute did not preserve history or update the tracking destination';
  end if;
  perform public.dispatch_status(dispatcher, incident, 'ARRIVED');
  perform public.dispatch_status(dispatcher, incident, 'CLOSED');
  if (select status from public.ambulances where id = vehicle) <> 'AVAILABLE' then
    raise exception 'Closure did not release the ambulance';
  end if;
end;
$$;
reset role;
rollback;
\echo Hospital handoff database checks passed.
