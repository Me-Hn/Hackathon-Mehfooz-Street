\set ON_ERROR_STOP on
begin;
\ir ../seed.sql

insert into auth.users (id) values
  ('40000000-0000-4000-8000-000000000001'), ('40000000-0000-4000-8000-000000000002'),
  ('40000000-0000-4000-8000-000000000003'), ('40000000-0000-4000-8000-000000000004');
insert into public.profiles (id, display_name)
select id, 'Demo User' from auth.users;
insert into public.provider_memberships (provider_id, profile_id, role) values
  ('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', 'DISPATCHER'),
  ('10000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000003', 'DISPATCHER'),
  ('10000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000004', 'DRIVER');

set local role service_role;
do $$
declare
  citizen uuid := '40000000-0000-4000-8000-000000000001';
  dispatcher_a uuid := '40000000-0000-4000-8000-000000000002';
  dispatcher_b uuid := '40000000-0000-4000-8000-000000000003';
  driver_b uuid := '40000000-0000-4000-8000-000000000004';
  vehicle_a uuid := '20000000-0000-4000-8000-000000000001';
  vehicle_b uuid := '20000000-0000-4000-8000-000000000002';
  first uuid;
  second uuid;
  third uuid;
  offer_a uuid;
  offer_b uuid;
  competing uuid;
  outcome jsonb;
begin
  first := (public.create_emergency_report(citizen, 'dispatch-1', 'MEDICAL', 67.03, 24.87, 'Demo gate', null)->>'incidentId')::uuid;
  second := (public.create_emergency_report(citizen, 'dispatch-2', 'OTHER', 67.08, 24.92, 'Demo gate', null)->>'incidentId')::uuid;
  if public.dispatch_candidates(citizen, first, null)->0->>'ambulance_id' is distinct from vehicle_a::text then
    raise exception 'Spatial shortlist order is wrong';
  end if;

  outcome := public.dispatch_step(citizen, first, null, 'START', null, array[vehicle_a, vehicle_b], 45);
  select id into strict offer_a from public.assignments where incident_id = first and status = 'PENDING';
  if outcome->>'status' <> 'SEARCHING' or jsonb_array_length(public.dispatch_inbox(dispatcher_b)) <> 0 then
    raise exception 'Pending offer leaked or appeared confirmed';
  end if;
  begin
    perform public.dispatch_step(dispatcher_b, first, offer_a, 'ACCEPT', null, array[]::uuid[], 45);
    raise exception 'Another provider accepted an offer';
  exception when sqlstate 'PT403' then null;
  end;

  perform public.dispatch_step(dispatcher_a, first, offer_a, 'BUSY', null, array[vehicle_a, vehicle_b], 45);
  select id into strict offer_b from public.assignments where incident_id = first and status = 'PENDING' and ambulance_id = vehicle_b;
  perform public.dispatch_step(citizen, second, null, 'START', null, array[vehicle_b], 45);
  select id into strict competing from public.assignments where incident_id = second and status = 'PENDING';

  perform public.dispatch_step(dispatcher_b, first, offer_b, 'ACCEPT', driver_b, array[]::uuid[], 45);
  perform public.dispatch_step(dispatcher_b, first, offer_b, 'ACCEPT', driver_b, array[]::uuid[], 45);
  if (select count(*) from public.incident_status_history where incident_id = first and status = 'ASSIGNED') <> 1 then
    raise exception 'Accept replay changed the audit trail';
  end if;
  begin
    perform public.dispatch_step(dispatcher_b, second, competing, 'ACCEPT', driver_b, array[]::uuid[], 45);
    raise exception 'Competing offer double booked the ambulance';
  exception when sqlstate 'PT409' then null;
  end;
  begin
    perform public.dispatch_status(driver_b, first, 'ARRIVED');
    raise exception 'Driver skipped a required transition';
  exception when sqlstate 'PT409' then null;
  end;
  perform public.dispatch_status(driver_b, first, 'EN_ROUTE');
  perform public.dispatch_status(citizen, first, 'CANCELLED');
  if (select status from public.ambulances where id = vehicle_b) <> 'AVAILABLE' then
    raise exception 'Cancellation did not release the ambulance';
  end if;

  third := (public.create_emergency_report(citizen, 'dispatch-3', 'MEDICAL', 67.032, 24.875, 'Demo gate', null)->>'incidentId')::uuid;
  perform public.dispatch_step(citizen, third, null, 'START', null, array[vehicle_a], 45);
  update public.assignments set offer_expires_at = clock_timestamp() - interval '1 second' where incident_id = third;
  outcome := public.dispatch_step(citizen, third, null, 'START', null, array[vehicle_b], 45);
  if outcome->>'outcome' <> 'AWAITING_PROVIDER' or not exists (
    select from public.assignments where incident_id = third and ambulance_id = vehicle_a and status = 'EXPIRED'
  ) then
    raise exception 'Expired offer did not advance to the next provider';
  end if;
  select id into strict offer_b from public.assignments where incident_id = third and status = 'PENDING';
  outcome := public.dispatch_step(dispatcher_b, third, offer_b, 'DECLINE', null, array[]::uuid[], 45);
  if outcome->>'outcome' <> 'NO_AVAILABLE_AMBULANCE' or outcome->>'status' <> 'SEARCHING' then
    raise exception 'Availability failure did not remain unassigned';
  end if;
end;
$$;
reset role;
rollback;
\echo Dispatch database checks passed.
