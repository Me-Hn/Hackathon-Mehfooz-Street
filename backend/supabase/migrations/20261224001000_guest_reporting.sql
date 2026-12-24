begin;

alter table public.incidents alter column created_by drop not null;
alter table public.incidents add column guest_key_hash text unique;
alter table public.reports alter column reported_by drop not null;
create unique index reports_guest_key_idx on public.reports (idempotency_key) where reported_by is null;

create or replace function public.create_emergency_report(
  p_reporter uuid, p_key text, p_category text, p_longitude public.longitude,
  p_latitude public.latitude, p_landmark text, p_notes text
) returns jsonb language plpgsql set search_path = '' as $$
declare
  original public.reports%rowtype;
  incident public.incidents%rowtype;
  replayed boolean;
begin
  if p_reporter is not null
      and not exists (select from public.profiles where id = p_reporter and role = 'CITIZEN') then
    raise sqlstate 'PT403' using message = 'Reporter is not a citizen';
  end if;
  if p_key is null or p_key !~ '^[A-Za-z0-9._~-]{1,128}$'
      or (p_reporter is null and p_key !~ '^[0-9a-f]{64}$')
      or p_category is null or p_category not in ('MEDICAL', 'ROAD_ACCIDENT', 'OTHER')
      or p_longitude is null or p_latitude is null or p_landmark is null
      or char_length(btrim(p_landmark)) > 160
      or (p_reporter is not null and btrim(p_landmark) = '') or char_length(p_notes) > 280 then
    raise sqlstate 'PT400' using message = 'Invalid report fields';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(coalesce(p_reporter::text, 'guest') || ':' || p_key, 0));
  if p_reporter is null then
    select * into original from public.reports where reported_by is null and idempotency_key = p_key;
  else
    select * into original from public.reports where reported_by = p_reporter and idempotency_key = p_key;
  end if;
  replayed := found;

  if replayed then
    if (original.category, original.longitude, original.latitude, original.landmark, original.notes)
      is distinct from (p_category, p_longitude, p_latitude, p_landmark, p_notes) then
      raise sqlstate 'PT409' using message = 'Idempotency key already used with different fields';
    end if;
    if p_reporter is null then
      -- Staff may link the report to another case. The private link stays with the original case.
      select * into strict incident from public.incidents where guest_key_hash = p_key;
    else
      select * into strict incident from public.incidents where id = original.incident_id;
    end if;
  else
    insert into public.incidents (created_by, category, longitude, latitude, guest_key_hash)
    values (p_reporter, p_category, p_longitude, p_latitude, case when p_reporter is null then p_key end)
    returning * into incident;

    insert into public.reports (incident_id, reported_by, idempotency_key, category, longitude, latitude, landmark, notes)
    values (incident.id, p_reporter, p_key, p_category, p_longitude, p_latitude, p_landmark, p_notes)
    returning * into original;

    insert into public.incident_status_history (incident_id, changed_by, status)
    values (incident.id, p_reporter, incident.status);
  end if;

  return jsonb_build_object(
    'reportId', original.id, 'incidentId', incident.id, 'status', incident.status,
    'createdAt', original.created_at, 'replayed', replayed
  );
end;
$$;

-- Only the service role invokes these functions. The API verifies the incident's guest key
-- before passing a null actor for a guest read or dispatch start.
create or replace function public.dispatch_scope(p_actor uuid, p_incident uuid, p_offer uuid)
returns boolean language sql stable set search_path = '' as $$
  select case when p_offer is null then exists (
    select from public.incidents where id = p_incident
      and (created_by = p_actor or (p_actor is null and guest_key_hash is not null))
  ) else exists (
    select from public.assignments offer
    join public.provider_memberships membership on membership.provider_id = offer.provider_id
    where offer.id = p_offer and offer.incident_id = p_incident
      and membership.profile_id = p_actor and membership.role = 'DISPATCHER'
  ) end;
$$;

create or replace function public.tracking_allowed(p_actor uuid, p_incident uuid, p_write boolean)
returns boolean language sql stable set search_path = '' as $$
  select (not p_write and exists (
      select from public.incidents where id = p_incident
        and (created_by = p_actor or (p_actor is null and guest_key_hash is not null))
    )) or exists (
      select from public.assignments assignment
      join public.provider_memberships membership on membership.provider_id = assignment.provider_id
      where assignment.incident_id = p_incident and assignment.status = 'ACCEPTED'
        and membership.profile_id = p_actor
        and (membership.role = 'DISPATCHER' or (membership.role = 'DRIVER' and assignment.driver_id = p_actor))
    );
$$;

commit;
