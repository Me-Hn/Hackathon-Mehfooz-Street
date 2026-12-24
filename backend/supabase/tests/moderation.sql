\set ON_ERROR_STOP on
begin;
\ir ../seed.sql

insert into auth.users (id) values ('40000000-0000-4000-8000-000000000001'), ('40000000-0000-4000-8000-000000000002');
insert into public.profiles (id, display_name, role) values
  ('40000000-0000-4000-8000-000000000001', 'Demo Reporter', 'CITIZEN'),
  ('40000000-0000-4000-8000-000000000002', 'Demo Moderator', 'MODERATOR');

set local role service_role;
do $$
declare
  citizen uuid := '40000000-0000-4000-8000-000000000001';
  moderator uuid := '40000000-0000-4000-8000-000000000002';
  incident uuid;
  flag uuid;
  outcome jsonb;
begin
  perform public.create_emergency_report(citizen, 'mod-1', 'MEDICAL', 67.03, 24.87, 'Demo gate', null);
  perform public.create_emergency_report(citizen, 'mod-2', 'MEDICAL', 67.03, 24.87, 'Demo gate', null);
  incident := (public.create_emergency_report(citizen, 'mod-3', 'MEDICAL', 67.03, 24.87, 'Demo gate', null)->>'incidentId')::uuid;
  select id into strict flag from public.moderation_flags where incident_id = incident and observed_count = 3;

  outcome := public.dispatch_step(citizen, incident, null, 'START', null, array['20000000-0000-4000-8000-000000000001'::uuid], 45);
  if outcome->>'outcome' <> 'AWAITING_PROVIDER' or jsonb_array_length(public.moderation_queue(moderator)) <> 1
      or (select count(*) from public.reports) <> 3 then
    raise exception 'A flagged report was rejected or blocked from dispatch';
  end if;
  begin
    perform public.moderation_queue(citizen);
    raise exception 'Citizen read the moderation queue';
  exception when sqlstate 'PT403' then null;
  end;
  perform public.moderation_review(moderator, flag, 'INVESTIGATE', 'Check duplicate demo activity');
  perform public.moderation_review(moderator, flag, 'DISMISS', 'Fictional false positive');
  if jsonb_array_length(public.moderation_queue(moderator)) <> 0 or not exists (
    select from public.moderation_reviews where flag_id = flag and reviewer_id = moderator
      and decision = 'DISMISS' and reason = 'Fictional false positive' and reviewed_at is not null
  ) or (select status from public.incidents where id = incident) <> 'SEARCHING' then
    raise exception 'Dismissal did not preserve its independent review and dispatch history';
  end if;
end;
$$;
reset role;
rollback;
\echo Moderation database checks passed.
