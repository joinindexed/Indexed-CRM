-- Indexed CRM: schema for its OWN Supabase project (separate from FP&A).
-- CRM logins live only here. Nobody gets an FP&A account or FP&A access through the CRM.
--
-- What it creates:
--   crm_roles   who can use the CRM:
--                 admin  super admin: everything, including Settings and the Scorecard
--                 sales  sales leader / salesperson: everything except Settings
--                 ops    operations: enters data; everything except Settings and the Scorecard
--   crm_bonus   bonus plans: row 0 = shared clawback list, rows 1+ = one plan each (email = whose plan).
--               Admins read all; everyone else reads only their own plan (and row 0). Only admins write:
--               admin and sales read it, only admin changes it.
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
--      Use 'sales' or 'ops' for others.
--
-- Rollback:
--   drop table if exists public.fpa_booked, public.crm_bonus, public.crm_data, public.crm_roles cascade;
--   drop function if exists public.crm_role(), public.crm_stamp(), public.crm_guard();

begin;

create table if not exists public.crm_roles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  role       text not null,
  created_at timestamptz not null default now()
);
-- Roles before 29 Nov 2026 were admin / editor / viewer.
alter table public.crm_roles drop constraint if exists crm_roles_role_check;
update public.crm_roles set role = 'sales' where role = 'editor';
update public.crm_roles set role = 'ops' where role = 'viewer';
alter table public.crm_roles add constraint crm_roles_role_check check (role in ('admin', 'sales', 'ops'));

create table if not exists public.crm_data (
  id         int primary key check (id = 1),
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by text not null default ''
);
insert into public.crm_data (id) values (1) on conflict (id) do nothing;

create table if not exists public.crm_bonus (
  id         int primary key,
  email      text,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by text not null default ''
);
-- First run: move the bonus plan out of the shared document.
insert into public.crm_bonus (id, data)
select 1, coalesce(data #> '{settings,bonus}', '{}'::jsonb) from public.crm_data where id = 1
on conflict (id) do nothing;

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
drop trigger if exists crm_stamp on public.crm_bonus;
create trigger crm_stamp before update on public.crm_bonus for each row execute function public.crm_stamp();

-- Guard on the shared document: the bonus plan never lands in it, and only an admin can change settings.
-- (auth.uid() is null in the SQL editor and for the service key, which are not restricted.)
create or replace function public.crm_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.data := new.data #- '{settings,bonus}';
  if auth.uid() is not null and coalesce(public.crm_role(), '') <> 'admin'
     and (new.data -> 'settings') is distinct from ((old.data #- '{settings,bonus}') -> 'settings') then
    raise exception 'Only a super admin can change CRM settings' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists crm_guard on public.crm_data;
create trigger crm_guard before update on public.crm_data for each row execute function public.crm_guard();
update public.crm_data set data = data #- '{settings,bonus}' where id = 1 and data #> '{settings,bonus}' is not null;

-- ── crm_data ──
alter table public.crm_data enable row level security;
revoke all on public.crm_data from anon;
revoke insert, delete, truncate on public.crm_data from authenticated;
grant select, update on public.crm_data to authenticated;
drop policy if exists "crm: role holders read" on public.crm_data;
drop policy if exists "crm: admin and editor write" on public.crm_data;
drop policy if exists "crm: role holders write" on public.crm_data;
create policy "crm: role holders read" on public.crm_data
  for select to authenticated using ((select public.crm_role()) is not null);
create policy "crm: role holders write" on public.crm_data
  for update to authenticated
  using ((select public.crm_role()) in ('admin', 'sales', 'ops'))
  with check ((select public.crm_role()) in ('admin', 'sales', 'ops'));

-- ── crm_bonus ──  one row per person's plan (id >= 1, email = whose plan) plus row 0 (shared clawback list).
alter table public.crm_bonus drop constraint if exists crm_bonus_id_check;
alter table public.crm_bonus add column if not exists email text;
alter table public.crm_bonus enable row level security;
revoke all on public.crm_bonus from anon;
revoke delete, truncate on public.crm_bonus from authenticated;
grant select, insert, update on public.crm_bonus to authenticated;
drop policy if exists "crm: admin and sales read bonus" on public.crm_bonus;
drop policy if exists "crm: admin writes bonus" on public.crm_bonus;
drop policy if exists "crm: read own bonus plan" on public.crm_bonus;
drop policy if exists "crm: admin updates bonus" on public.crm_bonus;
drop policy if exists "crm: admin inserts bonus" on public.crm_bonus;
-- For now only admins read bonus plans (Scorecard hidden from Anirban and Ria). To let each person read their own
-- plan again, use:  using ((select public.crm_role()) = 'admin' or (id = 0 and (select public.crm_role()) is not null)
--   or ((select public.crm_role()) is not null and lower(email) = lower((select auth.jwt() ->> 'email'))))
create policy "crm: read own bonus plan" on public.crm_bonus
  for select to authenticated using ((select public.crm_role()) = 'admin');
create policy "crm: admin updates bonus" on public.crm_bonus
  for update to authenticated using ((select public.crm_role()) = 'admin') with check ((select public.crm_role()) = 'admin');
create policy "crm: admin inserts bonus" on public.crm_bonus
  for insert to authenticated with check ((select public.crm_role()) = 'admin');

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

-- ── Google Sheet sync + shared Deal IDs (Indexed-001, …) ──────────────────────
-- The sheet's Apps Script calls the Edge Function crm-sheet-sync with a token; only its SHA-256 is stored here.
-- Set or rotate it with:
--   insert into crm_private.sheet_link (id, token_sha256) values (1, encode(extensions.digest('<token>', 'sha256'), 'hex'))
--   on conflict (id) do update set token_sha256 = excluded.token_sha256, created_at = now();
create extension if not exists pgcrypto with schema extensions;
create schema if not exists crm_private;
revoke all on schema crm_private from public, anon, authenticated;
create table if not exists crm_private.sheet_link (id int primary key check (id = 1), token_sha256 text not null, created_at timestamptz not null default now());
revoke all on crm_private.sheet_link from public, anon, authenticated;
create or replace function public.crm_sheet_token_ok(token text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from crm_private.sheet_link where id = 1 and token_sha256 = encode(extensions.digest(token, 'sha256'), 'hex'))
$$;
revoke all on function public.crm_sheet_token_ok(text) from public, anon, authenticated;
grant execute on function public.crm_sheet_token_ok(text) to service_role;

-- One counter for Deal IDs, shared by the CRM app and the sheet, so they never collide.
create table if not exists crm_private.ref_counter (id int primary key check (id = 1), last int not null default 0);
insert into crm_private.ref_counter (id, last) values (1, 0) on conflict (id) do nothing;
revoke all on crm_private.ref_counter from public, anon, authenticated;
create or replace function public.crm_claim_refs(n int default 1)
returns setof text language plpgsql security definer set search_path = '' as $$
declare v_last int;
begin
  if n < 1 or n > 500 then raise exception 'n must be 1..500'; end if;
  if auth.uid() is not null and coalesce(public.crm_role(), '') not in ('admin', 'sales', 'ops') then
    raise exception 'No CRM role' using errcode = '42501';
  end if;
  update crm_private.ref_counter set last = last + n where id = 1 returning last into v_last;
  return query select 'Indexed-' || lpad(g::text, 3, '0') from generate_series(v_last - n + 1, v_last) g;
end $$;
revoke all on function public.crm_claim_refs(int) from public, anon;
grant execute on function public.crm_claim_refs(int) to authenticated, service_role;
create or replace function public.crm_bump_refs(seen int)
returns int language sql security definer set search_path = '' as $$
  update crm_private.ref_counter set last = greatest(last, seen) where id = 1 returning last
$$;
revoke all on function public.crm_bump_refs(int) from public, anon, authenticated;
grant execute on function public.crm_bump_refs(int) to service_role;
