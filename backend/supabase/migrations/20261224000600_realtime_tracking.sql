begin;

create table public.tracking_sessions (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.incidents (id),
  assignment_id uuid not null references public.assignments (id),
  started_by uuid not null references public.profiles (id),
  destination_hospital_id uuid references public.hospitals (id),
  leg text not null check (leg in ('PICKUP', 'HOSPITAL')),
  route jsonb not null,
  active boolean not null default true,
  step integer not null default -1,
  position_at timestamptz,
  started_at timestamptz not null default clock_timestamp()
);
create index tracking_sessions_latest on public.tracking_sessions (assignment_id, started_at desc);
create unique index tracking_sessions_one_active on public.tracking_sessions (incident_id) where active;
alter table public.tracking_sessions enable row level security;
revoke all on public.tracking_sessions from public, anon, authenticated;
grant select, insert, update on public.tracking_sessions to service_role;

create function public.tracking_allowed(p_actor uuid, p_incident uuid, p_write boolean)
returns boolean language sql stable set search_path = '' as $$
  select (not p_write and exists (select from public.incidents where id = p_incident and created_by = p_actor))
    or exists (
      select from public.assignments assignment
      join public.provider_memberships membership on membership.provider_id = assignment.provider_id
      where assignment.incident_id = p_incident and assignment.status = 'ACCEPTED'
        and membership.profile_id = p_actor
        and (membership.role = 'DISPATCHER' or (membership.role = 'DRIVER' and assignment.driver_id = p_actor))
    );
$$;

create function public.tracking_snapshot(p_actor uuid, p_incident uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  incident public.incidents%rowtype;
  assignment public.assignments%rowtype;
  session public.tracking_sessions%rowtype;
  position public.ambulance_positions%rowtype;
begin
  if not public.tracking_allowed(p_actor, p_incident, false) then
    raise sqlstate 'PT403' using message = 'Tracking is outside the caller scope';
  end if;
  select * into strict incident from public.incidents where id = p_incident;
  select * into assignment from public.assignments where incident_id = p_incident and status = 'ACCEPTED';
  select * into session from public.tracking_sessions where assignment_id = assignment.id
    and (
      (leg = 'PICKUP' and incident.status in ('ASSIGNED', 'EN_ROUTE', 'PICKED_UP'))
      or (leg = 'HOSPITAL' and destination_hospital_id = incident.destination_hospital_id
        and incident.status in ('TO_HOSPITAL', 'ARRIVED'))
    )
    order by started_at desc limit 1;
  if session.position_at is not null then
    select * into position from public.ambulance_positions where ambulance_id = assignment.ambulance_id
      and recorded_at = session.position_at;
  end if;
  return jsonb_build_object(
    'incidentId', incident.id, 'status', incident.status, 'simulated', true,
    'assignment', case when assignment.id is not null then jsonb_build_object('accepted', true) end,
    'positionState', case when position.recorded_at is null then 'NO_POSITION'
      when position.recorded_at < clock_timestamp() - interval '8 seconds' then 'STALE' else 'SIMULATED' end,
    'position', case when position.recorded_at is not null then jsonb_build_object(
      'longitude', position.longitude, 'latitude', position.latitude, 'recordedAt', position.recorded_at) end,
    'routeState', case when session.id is null then 'UNAVAILABLE' else 'AVAILABLE' end,
    'route', session.route, 'leg', session.leg,
    'active', coalesce(session.active and incident.status not in ('PICKED_UP', 'ARRIVED'), false),
    'etaBasis', case when session.route->>'source' = 'OSRM' then 'ESTIMATE_WITHOUT_LIVE_TRAFFIC' else 'UNKNOWN' end
  );
end;
$$;

create function public.tracking_context(p_actor uuid, p_incident uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  incident public.incidents%rowtype;
  position public.ambulance_positions%rowtype;
  hospital public.hospitals%rowtype;
begin
  if not public.tracking_allowed(p_actor, p_incident, true) then
    raise sqlstate 'PT403' using message = 'Assigned staff are required';
  end if;
  select * into strict incident from public.incidents where id = p_incident;
  select position_row.* into position from public.ambulance_positions position_row
  join public.assignments assignment on assignment.ambulance_id = position_row.ambulance_id
  where assignment.incident_id = p_incident and assignment.status = 'ACCEPTED';
  if not found then
    return null;
  end if;

  if incident.status in ('ASSIGNED', 'EN_ROUTE') then
    return jsonb_build_object('leg', 'PICKUP', 'destination', null,
      'start', jsonb_build_array(position.longitude, position.latitude),
      'finish', jsonb_build_array(incident.longitude, incident.latitude));
  end if;
  if incident.status = 'TO_HOSPITAL' and incident.destination_hospital_id is not null then
    select * into strict hospital from public.hospitals where id = incident.destination_hospital_id;
    return jsonb_build_object('leg', 'HOSPITAL', 'destination', hospital.id,
      'start', jsonb_build_array(position.longitude, position.latitude),
      'finish', jsonb_build_array(hospital.longitude, hospital.latitude));
  end if;
  raise sqlstate 'PT409' using message = 'This incident state cannot start tracking';
end;
$$;

create function public.tracking_start(p_actor uuid, p_incident uuid, p_leg text, p_destination uuid, p_route jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  context jsonb;
  current_session public.tracking_sessions%rowtype;
  assignment uuid;
begin
  perform id from public.incidents where id = p_incident for update;
  context := public.tracking_context(p_actor, p_incident);
  if context is null or context->>'leg' is distinct from p_leg
      or (context->>'destination')::uuid is distinct from p_destination then
    raise sqlstate 'PT409' using message = 'Routing context changed';
  end if;
  select id into strict assignment from public.assignments where incident_id = p_incident and status = 'ACCEPTED';
  select * into current_session from public.tracking_sessions where incident_id = p_incident and active for update;
  if found and current_session.assignment_id = assignment and current_session.leg = p_leg
      and current_session.destination_hospital_id is not distinct from p_destination then
    return jsonb_build_object('id', current_session.id, 'step', current_session.step, 'route', current_session.route);
  end if;
  update public.tracking_sessions set active = false where incident_id = p_incident and active;
  insert into public.tracking_sessions (incident_id, assignment_id, started_by, destination_hospital_id, leg, route)
  values (p_incident, assignment, p_actor, p_destination, p_leg, p_route)
  returning * into current_session;
  return jsonb_build_object('id', current_session.id, 'step', current_session.step, 'route', current_session.route);
end;
$$;

create function public.tracking_tick(
  p_session uuid, p_step integer, p_longitude public.longitude, p_latitude public.latitude, p_last boolean
) returns jsonb language plpgsql set search_path = '' as $$
declare
  session public.tracking_sessions%rowtype;
  incident public.incidents%rowtype;
  vehicle uuid;
  stamp timestamptz;
begin
  select * into session from public.tracking_sessions where id = p_session;
  if not found then return jsonb_build_object('active', false, 'changed', false); end if;
  select * into strict incident from public.incidents where id = session.incident_id for update;
  select * into strict session from public.tracking_sessions where id = p_session for update;
  if not session.active then return jsonb_build_object('active', false, 'changed', false); end if;
  select ambulance_id into vehicle from public.assignments where id = session.assignment_id and status = 'ACCEPTED';
  if vehicle is null or not public.tracking_allowed(session.started_by, incident.id, true)
      or not ((session.leg = 'PICKUP' and incident.status in ('ASSIGNED', 'EN_ROUTE'))
        or (session.leg = 'HOSPITAL' and incident.status = 'TO_HOSPITAL'
          and session.destination_hospital_id is not distinct from incident.destination_hospital_id)) then
    update public.tracking_sessions set active = false where id = p_session;
    return jsonb_build_object('active', false, 'changed', false);
  end if;
  if p_step <> session.step + 1 then
    return jsonb_build_object('active', false, 'changed', false);
  end if;
  stamp := clock_timestamp();
  insert into public.ambulance_positions (ambulance_id, longitude, latitude, recorded_at)
  values (vehicle, p_longitude, p_latitude, stamp) on conflict (ambulance_id) do update
  set longitude = excluded.longitude, latitude = excluded.latitude, recorded_at = excluded.recorded_at;
  update public.tracking_sessions set step = p_step, position_at = stamp, active = not p_last where id = p_session;
  return jsonb_build_object('active', not p_last, 'changed', true);
end;
$$;

create function public.tracking_stop(p_actor uuid, p_incident uuid)
returns void language plpgsql set search_path = '' as $$
begin
  perform id from public.incidents where id = p_incident for update;
  if not public.tracking_allowed(p_actor, p_incident, true) then
    raise sqlstate 'PT403' using message = 'Assigned staff are required';
  end if;
  update public.tracking_sessions set active = false where incident_id = p_incident and active;
end;
$$;

revoke all on function public.tracking_allowed(uuid, uuid, boolean), public.tracking_snapshot(uuid, uuid),
  public.tracking_context(uuid, uuid), public.tracking_start(uuid, uuid, text, uuid, jsonb),
  public.tracking_tick(uuid, integer, public.longitude, public.latitude, boolean), public.tracking_stop(uuid, uuid)
from public, anon, authenticated;
grant execute on function public.tracking_allowed(uuid, uuid, boolean), public.tracking_snapshot(uuid, uuid),
  public.tracking_context(uuid, uuid), public.tracking_start(uuid, uuid, text, uuid, jsonb),
  public.tracking_tick(uuid, integer, public.longitude, public.latitude, boolean), public.tracking_stop(uuid, uuid)
to service_role;

commit;
