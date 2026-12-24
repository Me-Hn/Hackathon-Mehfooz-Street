\set ON_ERROR_STOP on
\ir ../seed.sql

insert into auth.users (id)
select ('40000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid from generate_series(1, 9) n;

insert into public.profiles (id, display_name, role)
select id, 'Scenario User', case when id = '40000000-0000-4000-8000-000000000007' then 'MODERATOR' else 'CITIZEN' end
from auth.users;

insert into public.provider_memberships (provider_id, profile_id, role) values
  ('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000003', 'DISPATCHER'),
  ('10000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000004', 'DISPATCHER'),
  ('10000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000005', 'DRIVER');

insert into public.hospital_memberships (hospital_id, profile_id)
values ('30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000006');
