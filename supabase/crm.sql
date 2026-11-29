-- Indexed CRM: tables, row-level security and the live FP&A link.
-- Runs in the SAME Supabase project as the Indexed FP&A portal, so people sign in with the same email and password.
--
-- What it creates:
--   crm_data       one shared row (id = 1) holding the whole CRM document as jsonb, like forecast_data in FP&A.
--                  Saves are conditional on updated_at, so two people editing at once never overwrite each other.
--   crm_roles      who can use the CRM and how: admin (everything incl. settings), editor (deals, accounts,
--                  contacts, activity, inputs), viewer (read only).
--   crm_role()     the caller's CRM role (or null).
--   crm_fpa_booked(year)  booked revenue per FP&A client per invoice month, read from forecast_data.ar_fcst.
--                  SECURITY DEFINER, so CRM users see these totals without getting access to the rest of FP&A
--                  (cash, P&L, AP stay private).
--
-- How to apply (an admin does this once):
--   1. Supabase dashboard > SQL Editor > paste this file > Run. It is idempotent: running it again is safe.
--   2. Give people access (their FP&A login works; anyone without one: Authentication > Users > Invite):
--        insert into public.crm_roles (user_id, email, role)
--        select id, email, 'admin' from auth.users where email = 'karan@joinindexed.com'
--        on conflict (user_id) do update set role = excluded.role;
--      Repeat with 'editor' for Anjan and Anirban, 'viewer' for anyone who should only look.
--   3. Open the CRM, sign in as an admin. If the shared row is empty it offers "Load starting data".
--
-- Rollback:
--   drop function if exists public.crm_fpa_booked(int); drop function if exists public.crm_role();
--   drop table if exists public.crm_data; drop table if exists public.crm_roles;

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

-- The caller's CRM role. SECURITY DEFINER so policies can read crm_roles regardless of its own policies.
create or replace function public.crm_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.crm_roles where user_id = auth.uid() limit 1
$$;
revoke all on function public.crm_role() from public, anon;
grant execute on function public.crm_role() to authenticated;

-- Server-side stamp: updated_at always moves on save, and updated_by is the signed-in email (not what the client says).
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

-- ── crm_roles ──  each user reads only their own row; roles are changed in the dashboard or with the service key.
alter table public.crm_roles enable row level security;
revoke all on public.crm_roles from anon;
revoke insert, update, delete, truncate on public.crm_roles from authenticated;
grant select on public.crm_roles to authenticated;
drop policy if exists "crm: read own role" on public.crm_roles;
create policy "crm: read own role" on public.crm_roles
  for select to authenticated using (user_id = auth.uid());

-- ── Live FP&A link ──
-- Booked revenue = AR pipeline rows (forecast and invoiced) whose invoice month falls in p_year, in USD.
-- Same basis as the FP&A dashboard's full-year revenue forecast: invoiceMonth (or invoiceDate), usdValue.
-- invoiceMonth is stored like 'Jan 2027'; invoiceDate like '2027-01-15'. Either works.
create or replace function public.crm_fpa_booked(p_year int)
returns table (client text, entity text, month text, amount numeric)
language plpgsql stable security definer set search_path = public as $$
declare ar jsonb;
begin
  if (select public.crm_role()) is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select to_jsonb(f.ar_fcst) into ar from public.forecast_data f where f.id = 1;
  if ar is null then return; end if;
  if jsonb_typeof(ar) = 'string' then ar := (ar #>> '{}')::jsonb; end if;   -- stored as text in older rows
  return query
  with r as (
    select e as row,
           coalesce(
             case when (e ->> 'invoiceDate') ~ '^\d{4}-\d{2}' then left(e ->> 'invoiceDate', 7) end,
             case when (e ->> 'invoiceMonth') ~* '^[A-Za-z]{3,9}\s+\d{4}$'
                  then to_char(to_date('1 ' || (e ->> 'invoiceMonth'), 'DD Mon YYYY'), 'YYYY-MM') end,
             case when (e ->> 'invoiceMonth') ~ '^\d{4}-\d{2}' then left(e ->> 'invoiceMonth', 7) end
           ) as ym
    from jsonb_array_elements(ar) e
  )
  select coalesce(r.row ->> 'client', 'Unknown')::text,
         upper(coalesce(r.row ->> 'entity', 'BH'))::text,
         r.ym::text,
         sum(coalesce(nullif(r.row ->> 'usdValue', '')::numeric, 0))
  from r
  where r.ym like p_year::text || '-%'
  group by 1, 2, 3
  order by 1, 3;
end $$;
revoke all on function public.crm_fpa_booked(int) from public, anon;
grant execute on function public.crm_fpa_booked(int) to authenticated;

commit;

-- Check:
--   select tablename, policyname, cmd from pg_policies where tablename in ('crm_data','crm_roles') order by 1, 2;
--   select * from public.crm_roles;
