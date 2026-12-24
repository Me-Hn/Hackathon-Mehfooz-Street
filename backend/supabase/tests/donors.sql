\set ON_ERROR_STOP on
begin;
\ir ../seed.sql

insert into auth.users (id) values
  ('40000000-0000-4000-8000-000000000001'), ('40000000-0000-4000-8000-000000000002'),
  ('40000000-0000-4000-8000-000000000003'), ('40000000-0000-4000-8000-000000000004');
insert into public.profiles (id, display_name) select id, 'Demo Donor User' from auth.users;
insert into public.hospital_memberships (hospital_id, profile_id) values
  ('30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001');

set local role service_role;
do $$
declare
  staff uuid := '40000000-0000-4000-8000-000000000001';
  donor uuid := '40000000-0000-4000-8000-000000000002';
  wrong_area uuid := '40000000-0000-4000-8000-000000000003';
  no_consent uuid := '40000000-0000-4000-8000-000000000004';
  hospital uuid := '30000000-0000-4000-8000-000000000001';
  expires timestamptz := clock_timestamp() + interval '1 day';
  first jsonb;
  retry jsonb;
  response jsonb;
  alert uuid;
  second uuid;
  third uuid;
begin
  begin
    perform public.donor_register(no_consent, 'O+', 'CENTRAL', true, false);
    raise exception 'Donor was registered without consent';
  exception when sqlstate 'PT400' then null;
  end;
  perform public.donor_register(donor, 'O+', 'CENTRAL', true, true);
  perform public.donor_register(wrong_area, 'O+', 'OTHER AREA', true, true);
  first := public.blood_request_create(staff, hospital, 'first', 'O+', 'CENTRAL', expires);
  retry := public.blood_request_create(staff, hospital, 'first', 'O+', 'CENTRAL', expires);
  if first->>'id' is distinct from retry->>'id' or first->>'verification' <> 'SIMULATED'
      or (select count(*) from public.donor_alerts) <> 1
      or jsonb_array_length(public.donor_inbox(wrong_area)) <> 0 then
    raise exception 'Private donor match, demo verification or request replay is incorrect';
  end if;
  select id into strict alert from public.donor_alerts where donor_id = donor;
  begin
    perform public.donor_respond(wrong_area, alert, 'INTERESTED');
    raise exception 'Unrelated donor could answer an alert';
  exception when sqlstate 'PT403' then null;
  end;
  response := public.donor_respond(donor, alert, 'INTERESTED');
  if response->>'meaning' <> 'DEMO_INTEREST_ONLY'
      or public.blood_requests_list(staff, hospital)->0->>'interested_count' <> '1' then
    raise exception 'Donor interest was not recorded safely';
  end if;
  perform public.donor_withdraw(donor);
  second := (public.blood_request_create(staff, hospital, 'after-withdrawal', 'O+', 'CENTRAL', expires)->>'id')::uuid;
  if exists (select from public.donor_alerts where request_id = second) then
    raise exception 'Withdrawn donor received a new match';
  end if;
  begin
    perform public.donor_inbox(donor);
    raise exception 'Withdrawn donor could still read alerts';
  exception when sqlstate 'PT403' then null;
  end;
  perform public.blood_request_close(staff, hospital, second);
  third := (public.blood_request_create(staff, hospital, 'expires', 'O+', 'CENTRAL', expires)->>'id')::uuid;
  perform public.donor_register(donor, 'O+', 'CENTRAL', true, true);
  select id into strict alert from public.donor_alerts where donor_id = donor and request_id = third;
  update public.blood_requests set verified_demo_at = '2000-01-01Z', expires_at = '2000-01-02Z' where id = third;
  begin
    perform public.donor_respond(donor, alert, 'INTERESTED');
    raise exception 'Expired request accepted interest';
  exception when sqlstate 'PT409' then null;
  end;
  if not exists (select from jsonb_array_elements(public.blood_requests_list(staff, hospital)) entry
      where entry->>'id' = third::text and entry->>'status' = 'EXPIRED') then
    raise exception 'Expired request was still shown as open';
  end if;
end;
$$;
reset role;
rollback;
\echo Donor readiness database checks passed.
