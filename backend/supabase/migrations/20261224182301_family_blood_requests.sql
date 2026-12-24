begin;

-- Existing hospital-led donor alerts keep using broad_area. Family-led matching uses city.
alter table public.donor_profiles
  add column city text check (city ~ '^[A-Z0-9][A-Z0-9 -]{1,38}[A-Z0-9]$'),
  add column phone text check (phone ~ '^[+]?[0-9]{7,15}$');

create table public.family_blood_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9._~-]{1,128}$'),
  blood_group public.demo_blood_group not null,
  units integer not null check (units >= 1),
  hospital_location text not null check (length(btrim(hospital_location)) between 3 and 160),
  city text not null check (city ~ '^[A-Z0-9][A-Z0-9 -]{1,38}[A-Z0-9]$'),
  contact_phone text not null check (contact_phone ~ '^[+]?[0-9]{7,15}$'),
  status text not null default 'OPEN' check (status in ('OPEN', 'FULFILLED', 'CANCELLED')),
  created_at timestamptz not null default clock_timestamp(),
  unique (requester_id, idempotency_key)
);
create index family_blood_requests_match_idx on public.family_blood_requests (blood_group, city, created_at desc)
  where status = 'OPEN';
create index family_blood_requests_owner_idx on public.family_blood_requests (requester_id, created_at desc);

create table public.family_blood_responses (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.family_blood_requests (id),
  donor_id uuid references public.donor_profiles (profile_id),
  hospital_id uuid references public.hospitals (id),
  units_offered integer not null check (units_offered >= 1),
  hospital_contact_phone text check (hospital_contact_phone ~ '^[+]?[0-9]{7,15}$'),
  created_at timestamptz not null default clock_timestamp(),
  check ((donor_id is not null) <> (hospital_id is not null)),
  check (donor_id is null or (units_offered = 1 and hospital_contact_phone is null)),
  check (hospital_id is null or hospital_contact_phone is not null)
);
create unique index family_blood_responses_donor_idx on public.family_blood_responses (request_id, donor_id)
  where donor_id is not null;
create unique index family_blood_responses_hospital_idx on public.family_blood_responses (request_id, hospital_id)
  where hospital_id is not null;

alter table public.family_blood_requests enable row level security;
alter table public.family_blood_responses enable row level security;
revoke all on public.family_blood_requests, public.family_blood_responses from public, anon, authenticated;
grant select, insert, update on public.family_blood_requests, public.family_blood_responses to service_role;

create function public.family_donor_get(p_actor uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('bloodGroup', blood_group, 'city', city, 'phone', phone,
    'available', available, 'consentedAt', consented_at)
  from public.donor_profiles where profile_id = p_actor and withdrawn_at is null;
$$;

create function public.family_donor_upsert(
  p_actor uuid, p_group public.demo_blood_group, p_city text, p_phone text, p_available boolean
) returns jsonb language plpgsql set search_path = '' as $$
declare
  normalized_city text := upper(btrim(p_city));
  normalized_phone text := btrim(p_phone);
  existing_area public.demo_broad_area;
begin
  if normalized_city is null or normalized_city !~ '^[A-Z0-9][A-Z0-9 -]{1,38}[A-Z0-9]$'
      or normalized_phone is null or normalized_phone !~ '^[+]?[0-9]{7,15}$'
      or p_group is null or p_available is null then
    raise sqlstate 'PT400' using message = 'Blood group, city, phone and availability are required';
  end if;
  select broad_area into existing_area from public.donor_profiles where profile_id = p_actor;
  perform public.donor_register(p_actor, p_group, coalesce(existing_area, normalized_city::public.demo_broad_area),
    p_available, true);
  update public.donor_profiles set city = normalized_city, phone = normalized_phone,
    updated_at = clock_timestamp() where profile_id = p_actor;
  return public.family_donor_get(p_actor);
end;
$$;

create function public.family_blood_request_create(
  p_actor uuid, p_key text, p_group public.demo_blood_group, p_units integer,
  p_hospital_location text, p_city text, p_contact_phone text
) returns jsonb language plpgsql set search_path = '' as $$
declare
  normalized_city text := upper(btrim(p_city));
  normalized_location text := btrim(p_hospital_location);
  normalized_phone text := btrim(p_contact_phone);
  request public.family_blood_requests%rowtype;
begin
  if not exists (select from public.profiles where id = p_actor and role = 'CITIZEN') then
    raise sqlstate 'PT403' using message = 'Citizen profile required';
  end if;
  if p_key is null or p_key !~ '^[A-Za-z0-9._~-]{1,128}$' or p_group is null
      or p_units is null or p_units < 1
      or normalized_location is null or length(normalized_location) not between 3 and 160
      or normalized_city is null or normalized_city !~ '^[A-Z0-9][A-Z0-9 -]{1,38}[A-Z0-9]$'
      or normalized_phone is null or normalized_phone !~ '^[+]?[0-9]{7,15}$' then
    raise sqlstate 'PT400' using message = 'Invalid blood request';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('family blood:' || p_actor::text || ':' || p_key, 0));
  select * into request from public.family_blood_requests
    where requester_id = p_actor and idempotency_key = p_key;
  if found then
    if (request.blood_group, request.units, request.hospital_location, request.city, request.contact_phone)
        is distinct from (p_group, p_units, normalized_location, normalized_city, normalized_phone) then
      raise sqlstate 'PT409' using message = 'Idempotency key reused with different request';
    end if;
    return jsonb_build_object('id', request.id, 'status', request.status, 'replayed', true);
  end if;
  insert into public.family_blood_requests (
    requester_id, idempotency_key, blood_group, units, hospital_location, city, contact_phone
  ) values (p_actor, p_key, p_group, p_units, normalized_location, normalized_city, normalized_phone)
  returning * into request;
  return jsonb_build_object('id', request.id, 'status', request.status, 'replayed', false);
end;
$$;

create function public.family_blood_requests_owned(p_actor uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', request.id, 'bloodGroup', request.blood_group, 'units', request.units,
    'hospitalLocation', request.hospital_location, 'city', request.city,
    'contactPhone', request.contact_phone, 'status', request.status, 'createdAt', request.created_at,
    'responses', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', response.id, 'kind', case when response.donor_id is not null then 'DONOR' else 'HOSPITAL' end,
        'name', coalesce(profile.display_name, hospital.name), 'unitsOffered', response.units_offered,
        'contactPhone', coalesce(donor.phone, response.hospital_contact_phone),
        'createdAt', response.created_at
      ) order by response.created_at), '[]'::jsonb)
      from public.family_blood_responses response
      left join public.donor_profiles donor on donor.profile_id = response.donor_id
      left join public.profiles profile on profile.id = response.donor_id
      left join public.hospitals hospital on hospital.id = response.hospital_id
      where response.request_id = request.id
    )
  ) order by request.created_at desc), '[]'::jsonb)
  from public.family_blood_requests request where request.requester_id = p_actor;
$$;

create function public.family_blood_requests_matching(p_actor uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  donor public.donor_profiles%rowtype;
begin
  if not exists (select from public.profiles where id = p_actor and role = 'CITIZEN') then
    raise sqlstate 'PT403' using message = 'Citizen profile required';
  end if;
  select * into donor from public.donor_profiles where profile_id = p_actor;
  if not found then raise sqlstate 'PT403' using message = 'Donor profile required'; end if;
  if not donor.available or donor.withdrawn_at is not null or donor.city is null or donor.phone is null
      or not exists (select from public.profiles where id = p_actor and donor_opt_in) then
    return '[]'::jsonb;
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', request.id, 'bloodGroup', request.blood_group, 'units', request.units,
      'hospitalLocation', request.hospital_location, 'city', request.city,
      'createdAt', request.created_at,
      'responded', exists (select from public.family_blood_responses response
        where response.request_id = request.id and response.donor_id = p_actor)
    ) order by request.created_at desc), '[]'::jsonb)
    from public.family_blood_requests request
    where request.status = 'OPEN' and request.blood_group = donor.blood_group and request.city = donor.city
  );
end;
$$;

create function public.family_blood_requests_hospital(p_actor uuid, p_hospital uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  if not exists (select from public.hospital_memberships
      where hospital_id = p_hospital and profile_id = p_actor) then
    raise sqlstate 'PT403' using message = 'Hospital membership required';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', request.id, 'bloodGroup', request.blood_group, 'units', request.units,
      'hospitalLocation', request.hospital_location, 'city', request.city,
      'createdAt', request.created_at,
      'responded', exists (select from public.family_blood_responses response
        where response.request_id = request.id and response.hospital_id = p_hospital)
    ) order by request.created_at desc), '[]'::jsonb)
    from public.family_blood_requests request where request.status = 'OPEN'
  );
end;
$$;

create function public.family_blood_respond_donor(p_actor uuid, p_request uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  request public.family_blood_requests%rowtype;
  donor public.donor_profiles%rowtype;
  response public.family_blood_responses%rowtype;
begin
  select * into request from public.family_blood_requests where id = p_request for update;
  if not found then raise sqlstate 'PT404' using message = 'Blood request not found'; end if;
  if request.status <> 'OPEN' then raise sqlstate 'PT409' using message = 'Blood request is closed'; end if;
  select * into donor from public.donor_profiles where profile_id = p_actor;
  if not found or not donor.available or donor.withdrawn_at is not null or donor.city is null or donor.phone is null
      or donor.blood_group <> request.blood_group or donor.city <> request.city
      or not exists (select from public.profiles where id = p_actor and role = 'CITIZEN' and donor_opt_in) then
    raise sqlstate 'PT403' using message = 'Matching available donor required';
  end if;
  if exists (select from public.family_blood_responses where request_id = p_request and donor_id = p_actor) then
    raise sqlstate 'PT409' using message = 'Donor already responded';
  end if;
  insert into public.family_blood_responses (request_id, donor_id, units_offered)
    values (p_request, p_actor, 1) returning * into response;
  return jsonb_build_object('id', response.id, 'unitsOffered', response.units_offered);
end;
$$;

create function public.family_blood_respond_hospital(
  p_actor uuid, p_hospital uuid, p_request uuid, p_units integer, p_contact_phone text
) returns jsonb language plpgsql set search_path = '' as $$
declare
  request public.family_blood_requests%rowtype;
  response public.family_blood_responses%rowtype;
  normalized_phone text := btrim(p_contact_phone);
begin
  if not exists (select from public.hospital_memberships
      where hospital_id = p_hospital and profile_id = p_actor) then
    raise sqlstate 'PT403' using message = 'Hospital membership required';
  end if;
  if p_units is null or p_units < 1 or normalized_phone is null
      or normalized_phone !~ '^[+]?[0-9]{7,15}$' then
    raise sqlstate 'PT400' using message = 'Units and hospital contact phone required';
  end if;
  select * into request from public.family_blood_requests where id = p_request for update;
  if not found then raise sqlstate 'PT404' using message = 'Blood request not found'; end if;
  if request.status <> 'OPEN' then raise sqlstate 'PT409' using message = 'Blood request is closed'; end if;
  if exists (select from public.family_blood_responses where request_id = p_request and hospital_id = p_hospital) then
    raise sqlstate 'PT409' using message = 'Hospital already responded';
  end if;
  insert into public.family_blood_responses (request_id, hospital_id, units_offered, hospital_contact_phone)
    values (p_request, p_hospital, p_units, normalized_phone) returning * into response;
  return jsonb_build_object('id', response.id, 'unitsOffered', response.units_offered);
end;
$$;

create function public.family_blood_request_close(p_actor uuid, p_request uuid, p_status text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  request public.family_blood_requests%rowtype;
begin
  if p_status is null or p_status not in ('FULFILLED', 'CANCELLED') then
    raise sqlstate 'PT400' using message = 'Invalid final status';
  end if;
  select * into request from public.family_blood_requests where id = p_request for update;
  if not found then raise sqlstate 'PT404' using message = 'Blood request not found'; end if;
  if request.requester_id <> p_actor then raise sqlstate 'PT403' using message = 'Request owner required'; end if;
  if request.status <> 'OPEN' then raise sqlstate 'PT409' using message = 'Blood request is closed'; end if;
  update public.family_blood_requests set status = p_status where id = p_request returning * into request;
  return jsonb_build_object('id', request.id, 'status', request.status);
end;
$$;

revoke all on function public.family_donor_get(uuid),
  public.family_donor_upsert(uuid, public.demo_blood_group, text, text, boolean),
  public.family_blood_request_create(uuid, text, public.demo_blood_group, integer, text, text, text),
  public.family_blood_requests_owned(uuid), public.family_blood_requests_matching(uuid),
  public.family_blood_requests_hospital(uuid, uuid), public.family_blood_respond_donor(uuid, uuid),
  public.family_blood_respond_hospital(uuid, uuid, uuid, integer, text),
  public.family_blood_request_close(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.family_donor_get(uuid),
  public.family_donor_upsert(uuid, public.demo_blood_group, text, text, boolean),
  public.family_blood_request_create(uuid, text, public.demo_blood_group, integer, text, text, text),
  public.family_blood_requests_owned(uuid), public.family_blood_requests_matching(uuid),
  public.family_blood_requests_hospital(uuid, uuid), public.family_blood_respond_donor(uuid, uuid),
  public.family_blood_respond_hospital(uuid, uuid, uuid, integer, text),
  public.family_blood_request_close(uuid, uuid, text) to service_role;

commit;
