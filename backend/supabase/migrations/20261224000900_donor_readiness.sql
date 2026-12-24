begin;

create domain public.demo_blood_group as text
  check (value in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'));
create domain public.demo_broad_area as text
  check (value ~ '^[A-Z0-9][A-Z0-9 -]{1,38}[A-Z0-9]$');

create table public.donor_profiles (
  profile_id uuid primary key references public.profiles (id),
  blood_group public.demo_blood_group not null,
  broad_area public.demo_broad_area not null,
  available boolean not null,
  consented_at timestamptz not null,
  withdrawn_at timestamptz,
  updated_at timestamptz not null default clock_timestamp(),
  check (withdrawn_at is null or not available)
);
create index donor_profiles_match_idx on public.donor_profiles (blood_group, broad_area)
  where available and withdrawn_at is null;

create table public.blood_requests (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid not null references public.hospitals (id),
  created_by uuid not null references public.profiles (id),
  idempotency_key text not null,
  blood_group public.demo_blood_group not null,
  broad_area public.demo_broad_area not null,
  verified_demo_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  closed_at timestamptz,
  check (expires_at > verified_demo_at),
  unique (hospital_id, idempotency_key)
);
create index blood_requests_open_idx on public.blood_requests (blood_group, broad_area, expires_at)
  where closed_at is null;

create table public.donor_alerts (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.blood_requests (id),
  donor_id uuid not null references public.donor_profiles (profile_id),
  response text check (response in ('INTERESTED', 'DECLINED')),
  responded_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  unique (request_id, donor_id)
);
create index donor_alerts_inbox_idx on public.donor_alerts (donor_id, created_at desc);

alter table public.donor_profiles enable row level security;
alter table public.blood_requests enable row level security;
alter table public.donor_alerts enable row level security;
revoke all on public.donor_profiles, public.blood_requests, public.donor_alerts from public, anon, authenticated;
grant select, insert, update on public.donor_profiles, public.blood_requests, public.donor_alerts to service_role;

create function public.match_demo_donors(p_request uuid, p_donor uuid)
returns void language sql set search_path = '' as $$
  insert into public.donor_alerts (request_id, donor_id)
  select request.id, donor.profile_id
  from public.blood_requests request
  join public.donor_profiles donor on donor.blood_group = request.blood_group and donor.broad_area = request.broad_area
  join public.profiles profile on profile.id = donor.profile_id
  where (p_request is null or request.id = p_request) and (p_donor is null or donor.profile_id = p_donor)
    and request.closed_at is null and request.expires_at > clock_timestamp()
    and donor.available and donor.withdrawn_at is null and profile.donor_opt_in
  on conflict (request_id, donor_id) do nothing;
$$;

create function public.donor_get(p_actor uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('bloodGroup', blood_group, 'broadArea', broad_area, 'available', available,
    'consentedAt', consented_at, 'withdrawnAt', withdrawn_at)
  from public.donor_profiles where profile_id = p_actor;
$$;

create function public.donor_register(
  p_actor uuid, p_group public.demo_blood_group, p_area public.demo_broad_area, p_available boolean, p_consent boolean
) returns jsonb language plpgsql set search_path = '' as $$
begin
  if not exists (select from public.profiles where id = p_actor and role = 'CITIZEN') then
    raise sqlstate 'PT403' using message = 'Donor registration requires a citizen profile';
  end if;
  if p_consent is distinct from true or p_group is null or p_area is null or p_available is null then
    raise sqlstate 'PT400' using message = 'Consent, blood group, area and availability are required';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('mehfooz donor matching', 0));
  insert into public.donor_profiles as donor (profile_id, blood_group, broad_area, available, consented_at)
  values (p_actor, p_group, p_area, p_available, clock_timestamp())
  on conflict (profile_id) do update
  set blood_group = excluded.blood_group, broad_area = excluded.broad_area, available = excluded.available,
    consented_at = case when donor.withdrawn_at is null then donor.consented_at else excluded.consented_at end,
    withdrawn_at = null, updated_at = clock_timestamp();
  update public.profiles set donor_opt_in = true where id = p_actor;
  perform public.match_demo_donors(null, p_actor);
  return public.donor_get(p_actor);
end;
$$;

create function public.donor_withdraw(p_actor uuid)
returns void language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('mehfooz donor matching', 0));
  update public.donor_profiles set available = false, withdrawn_at = coalesce(withdrawn_at, clock_timestamp()),
    updated_at = clock_timestamp() where profile_id = p_actor;
  update public.profiles set donor_opt_in = false where id = p_actor;
end;
$$;

create function public.donor_request_status(p_closed timestamptz, p_expiry timestamptz)
returns text language sql stable set search_path = '' as $$
  select case when p_closed is not null then 'CLOSED' when p_expiry <= clock_timestamp() then 'EXPIRED' else 'OPEN' end;
$$;

create function public.blood_request_create(
  p_actor uuid, p_hospital uuid, p_key text, p_group public.demo_blood_group, p_area public.demo_broad_area,
  p_expires timestamptz
) returns jsonb language plpgsql set search_path = '' as $$
declare
  request public.blood_requests%rowtype;
  replayed boolean;
  stamp timestamptz;
begin
  if not exists (select from public.hospital_memberships where hospital_id = p_hospital and profile_id = p_actor) then
    raise sqlstate 'PT403' using message = 'Hospital membership required';
  end if;
  if p_key is null or p_key !~ '^[A-Za-z0-9._~-]{1,128}$' or p_group is null or p_area is null or p_expires is null then
    raise sqlstate 'PT400' using message = 'Request details are required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('mehfooz donor matching', 0));
  select * into request from public.blood_requests where hospital_id = p_hospital and idempotency_key = p_key;
  replayed := found;
  if replayed then
    if (request.blood_group, request.broad_area, request.expires_at) is distinct from (p_group, p_area, p_expires) then
      raise sqlstate 'PT409' using message = 'Blood-request key already used';
    end if;
  else
    stamp := clock_timestamp();
    if p_expires <= stamp or p_expires > stamp + interval '7 days' then
      raise sqlstate 'PT400' using message = 'Demo request expiry must be within seven days';
    end if;
    insert into public.blood_requests (
      hospital_id, created_by, idempotency_key, blood_group, broad_area, expires_at, verified_demo_at
    ) values (p_hospital, p_actor, p_key, p_group, p_area, p_expires, stamp) returning * into request;
    perform public.match_demo_donors(request.id, null);
  end if;

  return jsonb_build_object('id', request.id, 'status', public.donor_request_status(request.closed_at, request.expires_at),
    'verification', 'SIMULATED', 'expiresAt', request.expires_at, 'replayed', replayed);
end;
$$;

create function public.blood_requests_list(p_actor uuid, p_hospital uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  if not exists (select from public.hospital_memberships where hospital_id = p_hospital and profile_id = p_actor) then
    raise sqlstate 'PT403' using message = 'Hospital membership required';
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(entry) order by entry.verified_demo_at desc) from (
      select request.id, request.blood_group, request.broad_area, request.verified_demo_at, request.expires_at,
        public.donor_request_status(request.closed_at, request.expires_at) as status,
        (select count(*) from public.donor_alerts alert
          join public.donor_profiles donor on donor.profile_id = alert.donor_id
          where alert.request_id = request.id and alert.response = 'INTERESTED'
            and donor.withdrawn_at is null and donor.available and donor.blood_group = request.blood_group
            and donor.broad_area = request.broad_area) as interested_count
      from public.blood_requests request where request.hospital_id = p_hospital
      order by request.verified_demo_at desc limit 50
    ) entry
  ), '[]'::jsonb);
end;
$$;

create function public.blood_request_close(p_actor uuid, p_hospital uuid, p_request uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  request public.blood_requests%rowtype;
begin
  if not exists (select from public.hospital_memberships where hospital_id = p_hospital and profile_id = p_actor) then
    raise sqlstate 'PT403' using message = 'Hospital membership required';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('mehfooz donor matching', 0));
  select * into request from public.blood_requests where id = p_request and hospital_id = p_hospital for update;
  if not found then raise sqlstate 'PT403' using message = 'The request is outside this hospital scope'; end if;
  if public.donor_request_status(request.closed_at, request.expires_at) = 'OPEN' then
    update public.blood_requests set closed_at = clock_timestamp() where id = p_request returning * into request;
  end if;
  return jsonb_build_object('id', request.id, 'status', public.donor_request_status(request.closed_at, request.expires_at));
end;
$$;

create function public.donor_inbox(p_actor uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  if not exists (select from public.profiles where id = p_actor and donor_opt_in) then
    raise sqlstate 'PT403' using message = 'Donor consent is required';
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(entry) order by entry.created_at desc) from (
      select alert.id, request.id as request_id, request.blood_group, request.broad_area, request.expires_at,
        public.donor_request_status(request.closed_at, request.expires_at) as status,
        alert.response, alert.created_at
      from public.donor_alerts alert
      join public.blood_requests request on request.id = alert.request_id
      join public.donor_profiles donor on donor.profile_id = alert.donor_id
      where alert.donor_id = p_actor and donor.withdrawn_at is null
        and donor.blood_group = request.blood_group and donor.broad_area = request.broad_area
      order by alert.created_at desc limit 50
    ) entry
  ), '[]'::jsonb);
end;
$$;

create function public.donor_respond(p_actor uuid, p_alert uuid, p_response text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  request public.blood_requests%rowtype;
  alert public.donor_alerts%rowtype;
begin
  if p_response is null or p_response not in ('INTERESTED', 'DECLINED') then
    raise sqlstate 'PT400' using message = 'Invalid donor response';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('mehfooz donor matching', 0));
  select * into alert from public.donor_alerts where id = p_alert and donor_id = p_actor for update;
  if not found then raise sqlstate 'PT403' using message = 'Alert is outside donor scope'; end if;
  select * into strict request from public.blood_requests where id = alert.request_id;
  if not exists (
    select from public.donor_profiles donor join public.profiles profile on profile.id = donor.profile_id
    where donor.profile_id = p_actor and donor.withdrawn_at is null and donor.available and profile.donor_opt_in
      and donor.blood_group = request.blood_group and donor.broad_area = request.broad_area
  ) then
    raise sqlstate 'PT403' using message = 'Available and consented donor required';
  end if;
  if public.donor_request_status(request.closed_at, request.expires_at) <> 'OPEN' then
    raise sqlstate 'PT409' using message = 'This demo request is closed or expired';
  end if;
  if alert.response is distinct from p_response then
    update public.donor_alerts set response = p_response, responded_at = clock_timestamp()
    where id = alert.id returning * into alert;
  end if;
  return jsonb_build_object('alertId', alert.id, 'response', alert.response,
    'meaning', 'DEMO_INTEREST_ONLY', 'respondedAt', alert.responded_at);
end;
$$;

revoke all on function public.match_demo_donors(uuid, uuid), public.donor_get(uuid),
  public.donor_register(uuid, public.demo_blood_group, public.demo_broad_area, boolean, boolean),
  public.donor_withdraw(uuid), public.donor_request_status(timestamptz, timestamptz),
  public.blood_request_create(uuid, uuid, text, public.demo_blood_group, public.demo_broad_area, timestamptz),
  public.blood_requests_list(uuid, uuid), public.blood_request_close(uuid, uuid, uuid), public.donor_inbox(uuid),
  public.donor_respond(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.match_demo_donors(uuid, uuid), public.donor_get(uuid),
  public.donor_register(uuid, public.demo_blood_group, public.demo_broad_area, boolean, boolean),
  public.donor_withdraw(uuid), public.donor_request_status(timestamptz, timestamptz),
  public.blood_request_create(uuid, uuid, text, public.demo_blood_group, public.demo_broad_area, timestamptz),
  public.blood_requests_list(uuid, uuid), public.blood_request_close(uuid, uuid, uuid), public.donor_inbox(uuid),
  public.donor_respond(uuid, uuid, text) to service_role;

commit;
