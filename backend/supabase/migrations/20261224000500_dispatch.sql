begin;

alter table public.assignments
  add column offer_expires_at timestamptz,
  add column accepted_at timestamptz;

create unique index assignments_one_pending_incident
  on public.assignments (incident_id) where status = 'PENDING' and offer_expires_at is not null;

create function public.dispatch_scope(p_actor uuid, p_incident uuid, p_offer uuid)
returns boolean language sql stable set search_path = '' as $$
  select case when p_offer is null then exists (
    select from public.incidents where id = p_incident and created_by = p_actor
  ) else exists (
    select from public.assignments offer
    join public.provider_memberships membership on membership.provider_id = offer.provider_id
    where offer.id = p_offer and offer.incident_id = p_incident
      and membership.profile_id = p_actor and membership.role = 'DISPATCHER'
  ) end;
$$;

create function public.dispatch_candidates(p_actor uuid, p_incident uuid, p_offer uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  if not public.dispatch_scope(p_actor, p_incident, p_offer) then
    raise sqlstate 'PT403' using message = 'Dispatch access denied';
  end if;

  return coalesce((
    select jsonb_agg(to_jsonb(candidate) order by candidate.distance_metres, candidate.ambulance_id) from (
      select ambulance.id as ambulance_id, position.longitude, position.latitude,
        incident.longitude as pickup_longitude, incident.latitude as pickup_latitude,
        extensions.st_distance(position.location, incident.location) as distance_metres
      from public.incidents incident
      cross join public.ambulance_positions position
      join public.ambulances ambulance on ambulance.id = position.ambulance_id
      where incident.id = p_incident and incident.status in ('REQUESTED', 'SEARCHING')
        and ambulance.status = 'AVAILABLE'
        and extensions.st_dwithin(position.location, incident.location, 30000)
        and not exists (
          select from public.assignments previous
          where previous.incident_id = incident.id and previous.provider_id = ambulance.provider_id
            and (previous.status in ('DECLINED', 'EXPIRED') or previous.id = p_offer
              or (previous.status = 'PENDING' and previous.offer_expires_at <= clock_timestamp()))
        )
      order by distance_metres, ambulance.id
      limit 8
    ) candidate
  ), '[]'::jsonb);
end;
$$;

create function public.dispatch_step(
  p_actor uuid, p_incident uuid, p_offer uuid, p_action text, p_driver uuid, p_ranked uuid[], p_timeout integer
) returns jsonb language plpgsql set search_path = '' as $$
declare
  incident public.incidents%rowtype;
  offer public.assignments%rowtype;
  vehicle public.ambulances%rowtype;
  outcome text;
begin
  if not public.dispatch_scope(p_actor, p_incident, p_offer) then
    raise sqlstate 'PT403' using message = 'Dispatch access denied';
  end if;
  if p_action is null or p_action not in ('START', 'ACCEPT', 'DECLINE', 'BUSY')
      or (p_action = 'START') <> (p_offer is null)
      or p_timeout is null or p_timeout not between 5 and 600 then
    raise sqlstate 'PT400' using message = 'Invalid dispatch action';
  end if;

  select * into strict incident from public.incidents where id = p_incident for update;

  if p_action = 'START' then
    if incident.status not in ('REQUESTED', 'SEARCHING') then
      return jsonb_build_object('incidentId', p_incident, 'status', incident.status, 'outcome', 'UNCHANGED');
    end if;
    select * into offer from public.assignments where incident_id = p_incident and status = 'PENDING'
      and offer_expires_at is not null for update;
    if found then
      if offer.offer_expires_at > clock_timestamp() then
        return jsonb_build_object('incidentId', p_incident, 'status', incident.status, 'outcome', 'AWAITING_PROVIDER');
      end if;
      update public.assignments set status = 'EXPIRED', responded_at = now() where id = offer.id;
    end if;
  else
    select * into strict offer from public.assignments where id = p_offer for update;
    if p_action = 'ACCEPT' and offer.status = 'ACCEPTED' and offer.driver_id is not distinct from p_driver then
      return jsonb_build_object('incidentId', p_incident, 'status', incident.status, 'outcome', 'ACCEPTED');
    end if;
    if p_action in ('DECLINE', 'BUSY') and offer.status in ('DECLINED', 'EXPIRED') then
      return jsonb_build_object('incidentId', p_incident, 'status', incident.status, 'outcome', offer.status);
    end if;
    if offer.status <> 'PENDING' or incident.status <> 'SEARCHING' then
      raise sqlstate 'PT409' using message = 'Offer is no longer pending';
    end if;

    if p_action = 'ACCEPT' then
      if offer.offer_expires_at is null or offer.offer_expires_at <= clock_timestamp() then
        raise sqlstate 'PT409' using message = 'Offer expired';
      end if;
      if p_driver is not null and not exists (
        select from public.provider_memberships where profile_id = p_driver
          and provider_id = offer.provider_id and role = 'DRIVER'
      ) then
        raise sqlstate 'PT403' using message = 'Driver is outside the provider';
      end if;
      select * into vehicle from public.ambulances where id = offer.ambulance_id for update;
      if not found or vehicle.status <> 'AVAILABLE' or exists (
        select from public.assignments where ambulance_id = vehicle.id and status = 'ACCEPTED'
      ) then
        raise sqlstate 'PT409' using message = 'Ambulance is no longer available';
      end if;
      update public.assignments
      set status = 'ACCEPTED', driver_id = p_driver, responded_at = now(), accepted_at = now()
      where id = offer.id;
      update public.ambulances set status = 'BUSY' where id = vehicle.id;
      update public.incidents set status = 'ASSIGNED' where id = p_incident;
      insert into public.incident_status_history (incident_id, changed_by, status) values (p_incident, p_actor, 'ASSIGNED');
      return jsonb_build_object('incidentId', p_incident, 'status', 'ASSIGNED', 'outcome', 'ACCEPTED');
    end if;

    update public.assignments
    set status = case when offer_expires_at <= clock_timestamp() then 'EXPIRED' else 'DECLINED' end,
      responded_at = now()
    where id = offer.id;
  end if;

  if incident.status = 'REQUESTED' then
    update public.incidents set status = 'SEARCHING' where id = p_incident;
    insert into public.incident_status_history (incident_id, changed_by, status) values (p_incident, p_actor, 'SEARCHING');
  end if;
  select ambulance.* into vehicle
  from unnest(p_ranked) with ordinality as ranking(id, priority)
  join public.ambulances ambulance on ambulance.id = ranking.id
  where ambulance.status = 'AVAILABLE'
    and not exists (
      select from public.assignments previous where previous.incident_id = p_incident
        and previous.provider_id = ambulance.provider_id and previous.status in ('DECLINED', 'EXPIRED')
    )
  order by ranking.priority limit 1;
  if found then
    insert into public.assignments (incident_id, provider_id, ambulance_id, offer_expires_at)
    values (p_incident, vehicle.provider_id, vehicle.id, clock_timestamp() + make_interval(secs => p_timeout));
    outcome := 'AWAITING_PROVIDER';
  else
    outcome := 'NO_AVAILABLE_AMBULANCE';
  end if;
  return jsonb_build_object('incidentId', p_incident, 'status', 'SEARCHING', 'outcome', outcome);
end;
$$;

create function public.dispatch_inbox(p_actor uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  if not exists (select from public.provider_memberships where profile_id = p_actor and role = 'DISPATCHER') then
    raise sqlstate 'PT403' using message = 'Dispatcher membership required';
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(entry) order by entry.created_at desc) from (
      select offer.id, offer.incident_id, offer.provider_id, offer.ambulance_id, offer.status,
        offer.offer_expires_at, offer.created_at, incident.category
      from public.assignments offer join public.incidents incident on incident.id = offer.incident_id
      join public.provider_memberships membership on membership.provider_id = offer.provider_id
      where membership.profile_id = p_actor and membership.role = 'DISPATCHER'
        and (offer.status = 'ACCEPTED' or (offer.status = 'PENDING' and offer.offer_expires_at > clock_timestamp()))
      order by offer.created_at desc limit 50
    ) entry
  ), '[]'::jsonb);
end;
$$;

create function public.dispatch_status(p_actor uuid, p_incident uuid, p_next public.incident_status)
returns jsonb language plpgsql set search_path = '' as $$
declare
  incident public.incidents%rowtype;
  assignment public.assignments%rowtype;
  dispatcher boolean;
  driver boolean;
  owner_can_cancel boolean;
begin
  select * into incident from public.incidents where id = p_incident for update;
  if not found then
    raise sqlstate 'PT404' using message = 'Incident does not exist';
  end if;
  select * into assignment from public.assignments where incident_id = p_incident
    and (status = 'ACCEPTED' or (status = 'CANCELLED' and incident.status = 'CANCELLED' and accepted_at is not null)
      or (status = 'COMPLETED' and incident.status = 'CLOSED'))
    order by responded_at desc nulls last limit 1 for update;
  dispatcher := exists (select from public.provider_memberships where provider_id = assignment.provider_id
    and profile_id = p_actor and role = 'DISPATCHER');
  driver := coalesce(assignment.driver_id = p_actor, false) and exists (
    select from public.provider_memberships where provider_id = assignment.provider_id
      and profile_id = p_actor and role = 'DRIVER'
  );
  owner_can_cancel := incident.created_by = p_actor and p_next = 'CANCELLED'
    and incident.status in ('REQUESTED', 'SEARCHING', 'ASSIGNED', 'EN_ROUTE', 'CANCELLED');
  if not (dispatcher or driver or coalesce(owner_can_cancel, false)) then
    raise sqlstate 'PT403' using message = 'Incident is outside the caller’s dispatch scope';
  end if;
  if p_next = incident.status then
    return jsonb_build_object('incidentId', incident.id, 'status', incident.status);
  end if;
  if not coalesce(
    (incident.status = 'ASSIGNED' and p_next = 'EN_ROUTE')
    or (incident.status = 'EN_ROUTE' and p_next = 'PICKED_UP')
    or (incident.status = 'PICKED_UP' and p_next = 'TO_HOSPITAL' and incident.destination_hospital_id is not null)
    or (incident.status = 'TO_HOSPITAL' and p_next = 'ARRIVED')
    or (incident.status = 'ARRIVED' and p_next = 'CLOSED')
    or (p_next = 'CANCELLED' and (dispatcher or owner_can_cancel) and incident.status not in ('ARRIVED', 'CLOSED', 'CANCELLED')),
    false
  ) then
    raise sqlstate 'PT409' using message = 'Invalid incident transition';
  end if;
  if p_next in ('CANCELLED', 'CLOSED') then
    update public.assignments
    set status = case when p_next = 'CLOSED' and status = 'ACCEPTED' then 'COMPLETED' else 'CANCELLED' end
    where incident_id = p_incident and status in ('PENDING', 'ACCEPTED');
    if assignment.ambulance_id is not null then
      update public.ambulances set status = 'AVAILABLE' where id = assignment.ambulance_id and status = 'BUSY';
    end if;
  end if;
  update public.incidents set status = p_next where id = p_incident;
  insert into public.incident_status_history (incident_id, changed_by, status) values (p_incident, p_actor, p_next);
  return jsonb_build_object('incidentId', p_incident, 'status', p_next);
end;
$$;

revoke all on function public.dispatch_scope(uuid, uuid, uuid), public.dispatch_candidates(uuid, uuid, uuid),
  public.dispatch_step(uuid, uuid, uuid, text, uuid, uuid[], integer), public.dispatch_inbox(uuid),
  public.dispatch_status(uuid, uuid, public.incident_status) from public, anon, authenticated;
grant execute on function public.dispatch_scope(uuid, uuid, uuid), public.dispatch_candidates(uuid, uuid, uuid),
  public.dispatch_step(uuid, uuid, uuid, text, uuid, uuid[], integer), public.dispatch_inbox(uuid),
  public.dispatch_status(uuid, uuid, public.incident_status) to service_role;

commit;
