\set ON_ERROR_STOP on

begin;

insert into auth.users (id) values ('40000000-0000-4000-8000-000000000003');
insert into public.profiles (id, display_name) values ('40000000-0000-4000-8000-000000000003', 'Demo Donor');

set local role authenticated;
set local request.jwt.claim.sub = '40000000-0000-4000-8000-000000000003';
do $$
begin
  if (select donor_opt_in from public.profiles) is distinct from false then
    raise exception 'An ordinary profile must start without donor capability';
  end if;

  begin
    update public.profiles set role = 'MODERATOR';
    raise exception 'An ordinary user changed a profile role';
  exception when insufficient_privilege then
    null;
  end;
  begin
    update public.profiles set donor_opt_in = true;
    raise exception 'An ordinary user changed donor capability directly';
  exception when insufficient_privilege then
    null;
  end;
  if has_table_privilege('public.provider_memberships', 'INSERT, UPDATE')
      or has_table_privilege('public.hospital_memberships', 'INSERT, UPDATE') then
    raise exception 'An ordinary user can provision a membership';
  end if;
end;
$$;
reset role;

set local role service_role;
update public.profiles set donor_opt_in = true where id = '40000000-0000-4000-8000-000000000003';
do $$
begin
  if (select donor_opt_in from public.profiles where id = '40000000-0000-4000-8000-000000000003')
      is distinct from true then
    raise exception 'Trusted provisioning did not opt the citizen in';
  end if;
  begin
    update public.profiles set role = 'MODERATOR' where id = '40000000-0000-4000-8000-000000000003';
    raise exception 'Donor capability can be granted to a non-citizen';
  exception when check_violation then
    null;
  end;
end;
$$;
reset role;

rollback;
\echo Authorization database checks passed.
