-- Indexed CRM: schema for its OWN Supabase project (separate from FP&A).
-- CRM logins live only here. Nobody gets an FP&A account or FP&A access through the CRM.
--
-- What it creates:
--   crm_roles   who can use the CRM: admin (everything incl. settings), editor (deals, accounts, contacts,
--               activity, inputs), viewer (read only).
--   crm_data    one shared row (id = 1) holding the whole CRM document as jsonb. Saves are conditional on
--               updated_at, so two people editing at once never overwrite each other.
--   fpa_booked  a copy of FP&A booked revenue per client per invoice month, written ONLY by the hourly sync job
--               (.github/workflows/sync-fpa.yml) with the service key. Signed-in CRM users can read it; nobody
--               can change it from the browser.
--
-- How to apply (once, in the CRM project):
--   1. Supabase dashboard > SQL Editor > paste this file > Run. It is idempotent: running it again is safe.
--   2. Authentication > Sign In / Providers > Email: turn OFF "Allow new users to sign up".
--      (Accounts are created only by an admin. The anon key is public, so self sign-up must stay off.)
--   3. Authentication > Users > Add user > Create new user, for each person (tick "Auto Confirm User").
--   4. Give each person a role:
--        insert into public.crm_roles (user_id, email, role)
--        select id, email, 'admin' from auth.users where email = 'karan@joinindexed.com'
--        on conflict (user_id) do update set role = excluded.role;
--      Repeat with 'editor' or 'viewer' for others.
--
-- Rollback:
--   drop table if exists public.fpa_booked, public.crm_data, public.crm_roles cascade;
--   drop function if exists public.crm_role(), public.crm_stamp();

begin;

create table if not exists public.crm_roles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  role       text not null check (role in ('admin', 'editor', 'viewer')),
  created_at timestamptz not null default now()
);

create table if not exists public.crm_data (
  id         int primary key check (id = 1),
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by text not null default ''
);
insert into public.crm_data (id) values (1) on conflict (id) do nothing;

create table if not exists public.fpa_booked (
  client     text not null,
  entity     text not null default 'BH',
  month      text not null check (month ~ '^\d{4}-\d{2}$'),
  amount     numeric not null default 0,
  synced_at  timestamptz not null default now(),
  primary key (client, entity, month)
);

-- The caller's CRM role. SECURITY DEFINER so policies can read crm_roles regardless of its own policies.
create or replace function public.crm_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.crm_roles where user_id = auth.uid() limit 1
$$;
revoke all on function public.crm_role() from public, anon;
grant execute on function public.crm_role() to authenticated;

-- Server-side stamp: updated_at always moves on save; updated_by is the signed-in email, not what the browser says.
create or replace function public.crm_stamp()
returns trigger language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  new.updated_by := coalesce(auth.jwt() ->> 'email', new.updated_by, '');
  return new;
end $$;
drop trigger if exists crm_stamp on public.crm_data;
create trigger crm_stamp before update on public.crm_data for each row execute function public.crm_stamp();

-- ── crm_data ──
alter table public.crm_data enable row level security;
revoke all on public.crm_data from anon;
revoke insert, delete, truncate on public.crm_data from authenticated;
grant select, update on public.crm_data to authenticated;
drop policy if exists "crm: role holders read" on public.crm_data;
drop policy if exists "crm: admin and editor write" on public.crm_data;
create policy "crm: role holders read" on public.crm_data
  for select to authenticated using ((select public.crm_role()) is not null);
create policy "crm: admin and editor write" on public.crm_data
  for update to authenticated
  using ((select public.crm_role()) in ('admin', 'editor'))
  with check ((select public.crm_role()) in ('admin', 'editor'));

-- ── crm_roles ──  each user reads only their own row; roles are changed in the dashboard / SQL editor.
alter table public.crm_roles enable row level security;
revoke all on public.crm_roles from anon;
revoke insert, update, delete, truncate on public.crm_roles from authenticated;
grant select on public.crm_roles to authenticated;
drop policy if exists "crm: read own role" on public.crm_roles;
create policy "crm: read own role" on public.crm_roles
  for select to authenticated using (user_id = auth.uid());

-- ── fpa_booked ──  read-only for role holders; only the service key (sync job) writes.
alter table public.fpa_booked enable row level security;
revoke all on public.fpa_booked from anon;
revoke insert, update, delete, truncate on public.fpa_booked from authenticated;
grant select on public.fpa_booked to authenticated;
drop policy if exists "crm: role holders read fpa" on public.fpa_booked;
create policy "crm: role holders read fpa" on public.fpa_booked
  for select to authenticated using ((select public.crm_role()) is not null);

commit;

-- Check:
--   select tablename, policyname, cmd from pg_policies where schemaname = 'public' order by 1, 2;
--   select * from public.crm_roles;
--   select max(synced_at), count(*) from public.fpa_booked;
