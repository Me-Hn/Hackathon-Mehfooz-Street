\set ON_ERROR_STOP on
begin;

insert into auth.users (id) values
  ('40000000-0000-4000-8000-000000000001'),
  ('40000000-0000-4000-8000-000000000002'),
  ('40000000-0000-4000-8000-000000000003');
insert into public.profiles (id, display_name, role) values
  ('40000000-0000-4000-8000-000000000001', 'Demo Reporter A', 'CITIZEN'),
  ('40000000-0000-4000-8000-000000000002', 'Demo Reporter B', 'CITIZEN'),
  ('40000000-0000-4000-8000-000000000003', 'Demo Moderator', 'MODERATOR');

set local role service_role;
do $$
declare
  a uuid := '40000000-0000-4000-8000-000000000001';
  b uuid := '40000000-0000-4000-8000-000000000002';
  moderator uuid := '40000000-0000-4000-8000-000000000003';
  first jsonb;
  second jsonb;
  third jsonb;
  link_id uuid;
  separate_id uuid;
begin
  first := public.create_emergency_report(a, 'first', 'MEDICAL', 67.0300, 24.8700, 'Demo gate', null);
  second := public.create_emergency_report(b, 'second', 'MEDICAL', 67.0310, 24.8700, 'Demo entrance', null);
  select id into strict link_id from public.duplicate_suggestions where report_id = (second->>'reportId')::uuid;
  if jsonb_array_length(public.list_duplicate_suggestions(moderator)) <> 1
      or (select count(*) from public.incidents) <> 2 then
    raise exception 'Nearby match should be suggested without merging incidents';
  end if;
  perform public.create_emergency_report(a, 'distant', 'MEDICAL', 67.0810, 24.9210, 'Demo gate', null);
  perform public.create_emergency_report(a, 'other-category', 'OTHER', 67.0300, 24.8700, 'Demo gate', null);
  if (select count(*) from public.duplicate_suggestions) <> 1 then
    raise exception 'Distant or different-category report was flagged';
  end if;
  begin
    perform public.review_duplicate_suggestion(a, link_id, 'LINK');
    raise exception 'A citizen was able to review suggestions';
  exception when sqlstate 'PT403' then
    null;
  end;
  perform public.review_duplicate_suggestion(moderator, link_id, 'LINK');
  if (select count(*) from public.reports where incident_id = (first->>'incidentId')::uuid) <> 2
      or not exists (
        select from public.reports where id = (second->>'reportId')::uuid and reported_by = b
          and created_at = (second->>'createdAt')::timestamptz
      ) or (select status from public.incidents where id = (second->>'incidentId')::uuid) <> 'CANCELLED'
      or exists (select from public.assignments) then
    raise exception 'Link did not retain both reports and retire the independent source';
  end if;

  third := public.create_emergency_report(b, 'separate', 'MEDICAL', 67.0305, 24.8700, 'Separate demo', null);
  select id into strict separate_id from public.duplicate_suggestions where report_id = (third->>'reportId')::uuid;
  perform public.review_duplicate_suggestion(moderator, separate_id, 'KEEP_SEPARATE');
  if not exists (select from public.reports where id = (third->>'reportId')::uuid
      and incident_id = (third->>'incidentId')::uuid)
      or not exists (select from public.duplicate_suggestions where id = separate_id
        and status = 'KEPT_SEPARATE' and reviewed_by = moderator and reviewed_at is not null) then
    raise exception 'Separate review did not preserve the independent incident';
  end if;
end;
$$;
reset role;

rollback;
\echo Duplicate review database checks passed.
