begin;

alter table public.hospital_alerts add column superseded_at timestamptz;
alter table public.incident_status_history add column destination_hospital_id uuid references public.hospitals (id);

create function public.handoff_select(
  p_actor uuid, p_incident uuid, p_hospital uuid, p_key text, p_eta timestamptz, p_summary text
) returns jsonb language plpgsql set search_path = '' as $$
declare
  incident public.incidents%rowtype;
  alert public.hospital_alerts%rowtype;
begin
  select * into incident from public.incidents where id = p_incident for update;
  if not found or not public.tracking_allowed(p_actor, p_incident, true) then
    raise sqlstate 'PT403' using message = 'Assigned staff are required for handoff';
  end if;
  if p_key is null or p_key !~ '^[A-Za-z0-9._~-]{1,128}$'
      or char_length(p_summary) > 280 or (p_eta is not null and not isfinite(p_eta)) then
    raise sqlstate 'PT400' using message = 'Invalid handoff data';
  end if;
  select * into alert from public.hospital_alerts
  where incident_id = p_incident and hospital_id = p_hospital and idempotency_key = p_key;
  if found then
    if (alert.estimated_arrival_at, alert.patient_needs_summary) is distinct from (p_eta, p_summary) then
      raise sqlstate 'PT409' using message = 'Handoff idempotency key was already used';
    end if;
    return jsonb_build_object('alertId', alert.id, 'incidentId', p_incident, 'hospitalId', alert.hospital_id,
      'status', incident.status, 'replayed', true);
  end if;
  if incident.status not in ('PICKED_UP', 'TO_HOSPITAL') then
    raise sqlstate 'PT409' using message = 'Handoff requires a picked-up incident';
  end if;
  if not exists (select from public.hospitals where id = p_hospital) then
    raise sqlstate 'PT404' using message = 'Hospital does not exist';
  end if;

  update public.hospital_alerts set superseded_at = clock_timestamp()
  where incident_id = p_incident and superseded_at is null;
  if incident.destination_hospital_id is distinct from p_hospital then
    update public.tracking_sessions set active = false where incident_id = p_incident and active;
  end if;
  update public.incidents set status = 'TO_HOSPITAL', destination_hospital_id = p_hospital where id = p_incident;
  if incident.status <> 'TO_HOSPITAL' or incident.destination_hospital_id is distinct from p_hospital then
    insert into public.incident_status_history (incident_id, changed_by, status, destination_hospital_id)
    values (p_incident, p_actor, 'TO_HOSPITAL', p_hospital);
  end if;
  insert into public.hospital_alerts (
    incident_id, hospital_id, idempotency_key, estimated_arrival_at, patient_needs_summary, sent_at
  ) values (p_incident, p_hospital, p_key, p_eta, p_summary, clock_timestamp()) returning * into alert;

  return jsonb_build_object('alertId', alert.id, 'incidentId', p_incident, 'hospitalId', alert.hospital_id,
    'status', 'TO_HOSPITAL', 'replayed', false);
end;
$$;

create function public.hospital_inbox(p_actor uuid, p_hospital uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  if not exists (select from public.hospital_memberships where profile_id = p_actor and hospital_id = p_hospital) then
    raise sqlstate 'PT403' using message = 'Hospital membership is required';
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(entry) order by entry.sent_at desc) from (
      select id, incident_id, sent_at, estimated_arrival_at, patient_needs_summary,
        acknowledged_at, readiness, superseded_at
      from public.hospital_alerts where hospital_id = p_hospital
      order by sent_at desc limit 50
    ) entry
  ), '[]'::jsonb);
end;
$$;

create function public.handoff_ack(p_actor uuid, p_hospital uuid, p_alert uuid, p_readiness text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  alert public.hospital_alerts%rowtype;
  destination uuid;
  changed boolean;
begin
  if not exists (select from public.hospital_memberships where profile_id = p_actor and hospital_id = p_hospital) then
    raise sqlstate 'PT403' using message = 'Hospital membership is required';
  end if;
  select * into alert from public.hospital_alerts where id = p_alert and hospital_id = p_hospital;
  if not found then raise sqlstate 'PT403' using message = 'Alert is outside the hospital scope'; end if;
  select destination_hospital_id into destination from public.incidents where id = alert.incident_id for update;
  select * into strict alert from public.hospital_alerts where id = p_alert for update;
  if alert.superseded_at is not null or destination is distinct from p_hospital then
    raise sqlstate 'PT409' using message = 'The hospital alert has been superseded';
  end if;
  changed := alert.acknowledged_at is null or (p_readiness is not null and alert.readiness <> p_readiness);
  if changed then
    update public.hospital_alerts
    set acknowledged_at = coalesce(acknowledged_at, clock_timestamp()),
      acknowledged_by = coalesce(acknowledged_by, p_actor), readiness = coalesce(p_readiness, readiness)
    where id = p_alert returning * into alert;
  end if;
  return jsonb_build_object('alertId', alert.id, 'incidentId', alert.incident_id, 'hospitalId', alert.hospital_id,
    'acknowledgedAt', alert.acknowledged_at, 'readiness', alert.readiness, 'changed', changed);
end;
$$;

create function public.handoff_dispatch_view(p_actor uuid, p_incident uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  if not public.tracking_allowed(p_actor, p_incident, true) then
    raise sqlstate 'PT403' using message = 'Assigned staff are required for handoff';
  end if;
  return (
    select jsonb_build_object('alertId', id, 'hospitalId', hospital_id, 'sentAt', sent_at,
      'estimatedArrivalAt', estimated_arrival_at, 'acknowledgedAt', acknowledged_at, 'readiness', readiness)
    from public.hospital_alerts where incident_id = p_incident and superseded_at is null
    order by sent_at desc limit 1
  );
end;
$$;

revoke all on function public.handoff_select(uuid, uuid, uuid, text, timestamptz, text),
  public.hospital_inbox(uuid, uuid), public.handoff_ack(uuid, uuid, uuid, text),
  public.handoff_dispatch_view(uuid, uuid) from public, anon, authenticated;
grant execute on function public.handoff_select(uuid, uuid, uuid, text, timestamptz, text),
  public.hospital_inbox(uuid, uuid), public.handoff_ack(uuid, uuid, uuid, text),
  public.handoff_dispatch_view(uuid, uuid) to service_role;

commit;
