begin;

grant usage on schema extensions to service_role;

create table public.duplicate_settings (
  singleton boolean primary key default true check (singleton),
  radius_metres integer not null default 250 check (radius_metres between 1 and 2000),
  window_minutes integer not null default 10 check (window_minutes between 1 and 60)
);
insert into public.duplicate_settings default values;

create table public.duplicate_suggestions (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports (id),
  source_incident_id uuid not null references public.incidents (id),
  candidate_incident_id uuid not null references public.incidents (id),
  distance_metres integer not null check (distance_metres >= 0),
  status text not null default 'PENDING'
    check (status in ('PENDING', 'LINKED', 'KEPT_SEPARATE', 'SUPERSEDED')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id),
  unique (report_id, candidate_incident_id),
  check (source_incident_id <> candidate_incident_id)
);
create index duplicate_suggestions_queue on public.duplicate_suggestions (created_at desc) where status = 'PENDING';

alter table public.duplicate_settings enable row level security;
alter table public.duplicate_suggestions enable row level security;
revoke all on public.duplicate_settings, public.duplicate_suggestions from public, anon, authenticated;
grant select, insert, update on public.duplicate_settings, public.duplicate_suggestions to service_role;

create function public.suggest_duplicates() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.duplicate_suggestions (report_id, source_incident_id, candidate_incident_id, distance_metres)
  select new.id, new.incident_id, incident.id,
    round(extensions.st_distance(incident.location, new.location))::integer
  from public.incidents incident cross join public.duplicate_settings settings
  where incident.id <> new.incident_id
    and incident.status not in ('CLOSED', 'CANCELLED')
    and incident.category = new.category
    and incident.created_at between new.created_at - make_interval(mins => settings.window_minutes) and new.created_at
    and extensions.st_dwithin(incident.location, new.location, settings.radius_metres)
  order by extensions.st_distance(incident.location, new.location), incident.id
  limit 5;
  return new;
end;
$$;

create trigger suggest_duplicates_after_insert after insert on public.reports
for each row execute function public.suggest_duplicates();

create function public.can_review_duplicate(p_actor uuid, p_source uuid, p_target uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (select from public.profiles where id = p_actor and role = 'MODERATOR')
    or exists (
      select from public.provider_memberships membership
      join public.assignments assignment on assignment.provider_id = membership.provider_id
      where membership.profile_id = p_actor and membership.role = 'DISPATCHER'
        and assignment.incident_id in (p_source, p_target) and assignment.status in ('PENDING', 'ACCEPTED')
    );
$$;

create function public.list_duplicate_suggestions(p_actor uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  if not exists (select from public.profiles where id = p_actor and role = 'MODERATOR')
      and not exists (select from public.provider_memberships where profile_id = p_actor and role = 'DISPATCHER') then
    raise sqlstate 'PT403' using message = 'Duplicate review is staff-only';
  end if;

  return coalesce((
    select jsonb_agg(to_jsonb(entry) order by entry.created_at desc) from (
      select suggestion.id, suggestion.source_incident_id, suggestion.candidate_incident_id,
        suggestion.distance_metres, suggestion.created_at, candidate.category
      from public.duplicate_suggestions suggestion
      join public.incidents candidate on candidate.id = suggestion.candidate_incident_id
      where suggestion.status = 'PENDING'
        and public.can_review_duplicate(p_actor, suggestion.source_incident_id, suggestion.candidate_incident_id)
      order by suggestion.created_at desc, suggestion.id
      limit 50
    ) entry
  ), '[]'::jsonb);
end;
$$;

create function public.review_duplicate_suggestion(p_actor uuid, p_suggestion uuid, p_decision text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  item public.duplicate_suggestions%rowtype;
  current_incident uuid;
  result text;
begin
  if p_decision is null or p_decision not in ('LINK', 'KEEP_SEPARATE') then
    raise sqlstate 'PT400' using message = 'Invalid duplicate review decision';
  end if;
  select * into item from public.duplicate_suggestions where id = p_suggestion;
  if not found or not public.can_review_duplicate(p_actor, item.source_incident_id, item.candidate_incident_id) then
    raise sqlstate 'PT403' using message = 'Duplicate suggestion unavailable to reviewer';
  end if;

  select incident_id into strict current_incident from public.reports where id = item.report_id for update;
  select * into strict item from public.duplicate_suggestions where id = p_suggestion for update;
  result := case p_decision when 'LINK' then 'LINKED' else 'KEPT_SEPARATE' end;
  if item.status = result then
    return jsonb_build_object('id', item.id, 'status', item.status);
  end if;
  if item.status <> 'PENDING' or current_incident <> item.source_incident_id then
    raise sqlstate 'PT409' using message = 'Duplicate suggestion is no longer pending';
  end if;

  if p_decision = 'LINK' then
    perform id from public.incidents where id in (item.source_incident_id, item.candidate_incident_id)
      order by id for update;
    if not exists (select from public.incidents where id = item.source_incident_id and status in ('REQUESTED', 'SEARCHING'))
        or not exists (select from public.incidents where id = item.candidate_incident_id and status not in ('CLOSED', 'CANCELLED'))
        or exists (select from public.assignments where incident_id = item.source_incident_id
                   and status in ('PENDING', 'ACCEPTED', 'COMPLETED'))
        or exists (select from public.reports where incident_id = item.source_incident_id and id <> item.report_id) then
      raise sqlstate 'PT409' using message = 'The source or destination changed since the suggestion';
    end if;

    update public.reports set incident_id = item.candidate_incident_id where id = item.report_id;
    update public.incidents set status = 'CANCELLED' where id = item.source_incident_id;
    insert into public.incident_status_history (incident_id, changed_by, status)
    values (item.source_incident_id, p_actor, 'CANCELLED');
    update public.duplicate_suggestions set status = 'SUPERSEDED'
    where report_id = item.report_id and id <> item.id and status = 'PENDING';
  end if;

  update public.duplicate_suggestions set status = result, reviewed_at = now(), reviewed_by = p_actor
  where id = item.id;
  return jsonb_build_object('id', item.id, 'status', result);
end;
$$;

revoke all on function public.suggest_duplicates(), public.can_review_duplicate(uuid, uuid, uuid),
  public.list_duplicate_suggestions(uuid), public.review_duplicate_suggestion(uuid, uuid, text)
from public, anon, authenticated;
grant execute on function public.can_review_duplicate(uuid, uuid, uuid),
  public.list_duplicate_suggestions(uuid), public.review_duplicate_suggestion(uuid, uuid, text) to service_role;

commit;
