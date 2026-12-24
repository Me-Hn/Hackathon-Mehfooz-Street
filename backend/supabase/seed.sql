-- Fictional demo fixtures. Apply only in an approved demo or development database.
insert into public.provider_organizations (id, name) values
  ('10000000-0000-4000-8000-000000000001', 'Demo Provider A'),
  ('10000000-0000-4000-8000-000000000002', 'Demo Provider B')
on conflict (id) do nothing;

insert into public.ambulances (id, provider_id, call_sign) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'DEMO-A1'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'DEMO-B1')
on conflict (id) do nothing;

insert into public.ambulance_positions (ambulance_id, longitude, latitude) values
  ('20000000-0000-4000-8000-000000000001', 67.0300, 24.8700),
  ('20000000-0000-4000-8000-000000000002', 67.0810, 24.9210)
on conflict (ambulance_id) do nothing;

insert into public.hospitals (id, name, longitude, latitude) values
  ('30000000-0000-4000-8000-000000000001', 'Demo Hospital', 67.0490, 24.8870)
on conflict (id) do nothing;
