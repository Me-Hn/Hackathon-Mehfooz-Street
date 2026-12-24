begin;

alter table public.profiles
  add column donor_opt_in boolean not null default false,
  add constraint profiles_donor_requires_citizen check (not donor_opt_in or role = 'CITIZEN');

commit;
