begin;

create function public.create_emergency_report(
  p_reporter uuid, p_key text, p_category text, p_longitude public.longitude,
  p_latitude public.latitude, p_landmark text, p_notes text
) returns jsonb language plpgsql set search_path = '' as $$
declare
  original public.reports%rowtype;
  incident public.incidents%rowtype;
  replayed boolean;
begin
  if not exists (select from public.profiles where id = p_reporter and role = 'CITIZEN') then
    raise sqlstate 'PT403' using message = 'Reporter is not a citizen';
  end if;
  if p_key is null or p_key !~ '^[A-Za-z0-9._~-]{1,128}$'
      or p_category is null or p_category not in ('MEDICAL', 'ROAD_ACCIDENT', 'OTHER')
      or p_longitude is null or p_latitude is null or p_landmark is null
      or char_length(btrim(p_landmark)) not between 1 and 160 or char_length(p_notes) > 280 then
    raise sqlstate 'PT400' using message = 'Invalid report fields';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_reporter::text || ':' || p_key, 0));
  select * into original from public.reports where reported_by = p_reporter and idempotency_key = p_key;
  replayed := found;

  if replayed then
    if (original.category, original.longitude, original.latitude, original.landmark, original.notes)
      is distinct from (p_category, p_longitude, p_latitude, p_landmark, p_notes) then
      raise sqlstate 'PT409' using message = 'Idempotency key already used with different fields';
    end if;
    select * into strict incident from public.incidents where id = original.incident_id;
  else
    insert into public.incidents (created_by, category, longitude, latitude)
    values (p_reporter, p_category, p_longitude, p_latitude) returning * into incident;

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

revoke all on function public.create_emergency_report(uuid, text, text, public.longitude, public.latitude, text, text)
from public, anon, authenticated;

grant execute on function public.create_emergency_report(uuid, text, text, public.longitude, public.latitude, text, text)
to service_role;

commit;
