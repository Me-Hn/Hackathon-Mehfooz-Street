-- Stand-ins for Supabase objects in an empty, disposable PostGIS test database.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create table auth.users (id uuid primary key);

create function auth.uid() returns uuid
language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

grant usage on schema auth to authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
