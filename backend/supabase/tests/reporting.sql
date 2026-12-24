\set ON_ERROR_STOP on
begin;

insert into auth.users (id) values ('40000000-0000-4000-8000-000000000001');
insert into public.profiles (id, display_name)
values ('40000000-0000-4000-8000-000000000001', 'Demo Reporter');

set local role service_role;
do $$
declare
  citizen uuid := '40000000-0000-4000-8000-000000000001';
  first jsonb;
  retry jsonb;
begin
  first := public.create_emergency_report(citizen, 'demo-key', 'MEDICAL', 67.03, 24.87, 'Demo gate', null);
  retry := public.create_emergency_report(citizen, 'demo-key', 'MEDICAL', 67.03, 24.87, 'Demo gate', null);
  if first->>'status' is distinct from 'REQUESTED' or retry->>'replayed' is distinct from 'true'
      or first->>'incidentId' is distinct from retry->>'incidentId'
      or first->>'reportId' is distinct from retry->>'reportId' then
    raise exception 'Report receipt or replay did not match the committed rows';
  end if;
  if (select count(*) from public.incidents) <> 1 or (select count(*) from public.reports) <> 1
      or (select count(*) from public.incident_status_history where status = 'REQUESTED' and changed_by = citizen) <> 1
      or exists (select from public.assignments) then
    raise exception 'Expected one incident, report and initial audit entry with zero assignments';
  end if;
  begin
    perform public.create_emergency_report(citizen, 'demo-key', 'OTHER', 67.03, 24.87, 'Demo gate', null);
    raise exception 'Changing a report using an existing key succeeded';
  exception when sqlstate 'PT409' then
    null;
  end;
end;
$$;
reset role;

set local role service_role;
do $$
declare
  guest_hash text := repeat('a', 64);
  first jsonb;
  retry jsonb;
  incident_id uuid;
  signed_incident_id uuid;
begin
  first := public.create_emergency_report(null, guest_hash, 'ROAD_ACCIDENT', 67.03, 24.87, '', null);
  incident_id := (first->>'incidentId')::uuid;
  select id into strict signed_incident_id from public.incidents where created_by is not null;

  if not exists (select from public.incidents where id = incident_id and guest_key_hash = guest_hash and created_by is null)
      or not public.dispatch_scope(null, incident_id, null)
      or public.dispatch_scope(null, signed_incident_id, null)
      or not public.tracking_allowed(null, incident_id, false)
      or public.tracking_allowed(null, incident_id, true)
      or public.tracking_allowed(null, signed_incident_id, false) then
    raise exception 'Guest case or its scope is incorrect';
  end if;

  update public.reports set incident_id = signed_incident_id where id = (first->>'reportId')::uuid;
  retry := public.create_emergency_report(null, guest_hash, 'ROAD_ACCIDENT', 67.03, 24.87, '', null);
  if retry->>'replayed' is distinct from 'true' or retry->>'incidentId' is distinct from first->>'incidentId' then
    raise exception 'Linked guest report replay moved the private link to another case';
  end if;
end;
$$;
reset role;

set local role authenticated;
do $$
begin
  perform public.create_emergency_report(
    '40000000-0000-4000-8000-000000000001', 'forbidden', 'MEDICAL', 67.03, 24.87, 'Demo gate', null
  );
  raise exception 'An ordinary Data API client was able to call the trusted report function';
exception when insufficient_privilege then
  null;
end;
$$;
reset role;

rollback;
\echo Reporting database checks passed.
