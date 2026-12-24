begin;

create table public.moderation_settings (
  singleton boolean primary key default true check (singleton),
  report_threshold integer not null default 3 check (report_threshold between 2 and 100),
  window_minutes integer not null default 10 check (window_minutes between 1 and 60)
);
insert into public.moderation_settings default values;

create index reports_reporter_time_idx on public.reports (reported_by, created_at desc);

create table public.moderation_flags (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.incidents (id),
  report_id uuid not null unique references public.reports (id),
  signal text not null default 'REPEATED_SUBMISSIONS' check (signal = 'REPEATED_SUBMISSIONS'),
  observed_count integer not null,
  window_minutes integer not null,
  state text not null default 'OPEN' check (state in ('OPEN', 'INVESTIGATING', 'DISMISSED', 'REVIEWED')),
  created_at timestamptz not null default clock_timestamp()
);
create index moderation_flags_queue on public.moderation_flags (created_at desc)
  where state in ('OPEN', 'INVESTIGATING');

create table public.moderation_reviews (
  id uuid primary key default gen_random_uuid(),
  flag_id uuid not null references public.moderation_flags (id),
  reviewer_id uuid not null references public.profiles (id),
  decision text not null check (decision in ('DISMISS', 'INVESTIGATE', 'REVIEWED')),
  reason text not null check (char_length(btrim(reason)) between 1 and 280),
  reviewed_at timestamptz not null default clock_timestamp()
);
create index moderation_reviews_flag_idx on public.moderation_reviews (flag_id, reviewed_at desc);

alter table public.moderation_settings enable row level security;
alter table public.moderation_flags enable row level security;
alter table public.moderation_reviews enable row level security;
revoke all on public.moderation_settings, public.moderation_flags, public.moderation_reviews
from public, anon, authenticated;
grant select, update on public.moderation_settings to service_role;
grant select, insert, update on public.moderation_flags to service_role;
grant select, insert on public.moderation_reviews to service_role;

create function public.flag_repeated_report() returns trigger language plpgsql set search_path = '' as $$
declare
  settings public.moderation_settings%rowtype;
  submissions integer;
begin
  select * into settings from public.moderation_settings where singleton;
  if not found then return new; end if;

  perform pg_advisory_xact_lock(hashtextextended(new.reported_by::text, 1));
  select count(*) into submissions from public.reports
  where reported_by = new.reported_by and created_at >= clock_timestamp() - make_interval(mins => settings.window_minutes);
  if submissions >= settings.report_threshold then
    insert into public.moderation_flags (incident_id, report_id, observed_count, window_minutes)
    values (new.incident_id, new.id, submissions, settings.window_minutes)
    on conflict (report_id) do nothing;
  end if;
  return new;
end;
$$;

create trigger flag_repeated_report_after_insert after insert on public.reports
for each row execute function public.flag_repeated_report();

create function public.moderation_queue(p_actor uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  if not exists (select from public.profiles where id = p_actor and role = 'MODERATOR') then
    raise sqlstate 'PT403' using message = 'Moderator access required';
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(entry) order by entry.created_at desc) from (
      select flag.id, flag.incident_id, flag.signal, flag.observed_count, flag.window_minutes,
        flag.state, flag.created_at, incident.status as dispatch_status
      from public.moderation_flags flag
      join public.incidents incident on incident.id = flag.incident_id
      where flag.state in ('OPEN', 'INVESTIGATING')
      order by flag.created_at desc, flag.id limit 50
    ) entry
  ), '[]'::jsonb);
end;
$$;

create function public.moderation_review(p_actor uuid, p_flag uuid, p_decision text, p_reason text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  item public.moderation_flags%rowtype;
  review public.moderation_reviews%rowtype;
  next_state text;
begin
  if not exists (select from public.profiles where id = p_actor and role = 'MODERATOR') then
    raise sqlstate 'PT403' using message = 'Moderator access required';
  end if;
  next_state := case p_decision when 'DISMISS' then 'DISMISSED' when 'INVESTIGATE' then 'INVESTIGATING'
    when 'REVIEWED' then 'REVIEWED' end;
  if next_state is null or p_reason is null or char_length(btrim(p_reason)) not between 1 and 280 then
    raise sqlstate 'PT400' using message = 'Review decision and reason required';
  end if;
  select * into item from public.moderation_flags where id = p_flag for update;
  if not found then raise sqlstate 'PT404' using message = 'Moderation flag not found'; end if;
  select * into review from public.moderation_reviews where flag_id = p_flag order by reviewed_at desc limit 1;
  if not found or (review.reviewer_id, review.decision, review.reason) is distinct from (p_actor, p_decision, btrim(p_reason)) then
    insert into public.moderation_reviews (flag_id, reviewer_id, decision, reason)
    values (item.id, p_actor, p_decision, btrim(p_reason)) returning * into review;
    update public.moderation_flags set state = next_state where id = p_flag;
  end if;
  return jsonb_build_object('id', item.id, 'state', next_state, 'reviewedAt', review.reviewed_at);
end;
$$;

revoke all on function public.flag_repeated_report(), public.moderation_queue(uuid),
  public.moderation_review(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.moderation_queue(uuid), public.moderation_review(uuid, uuid, text, text)
to service_role;

commit;
