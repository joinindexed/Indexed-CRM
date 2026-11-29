-- Indexed CRM ↔ FP&A link, part 1 of 2. Run in the **FP&A** Supabase project (indexed-fpa).
--
-- Adds ONE read-only function, public.crm_export_booked(token). It returns booked revenue per client per invoice
-- month (USD, same basis as the FP&A dashboard) and nothing else. It only answers a caller that presents the
-- shared token; FP&A stores just the token's SHA-256 hash. No tables, rows or policies in FP&A are changed.
--
-- Replace __TOKEN__ with the same value used in fpa-link-crm-side.sql (the filled-in copy Karan has is ready to run).
-- To revoke the CRM's access at any time:  drop function public.crm_export_booked(text);

create schema if not exists crm_link;
revoke all on schema crm_link from public, anon, authenticated;

create table if not exists crm_link.token (
  id         int primary key check (id = 1),
  token_hash text not null,
  rotated_at timestamptz not null default now()
);
insert into crm_link.token (id, token_hash)
values (1, encode(extensions.digest('__TOKEN__', 'sha256'), 'hex'))
on conflict (id) do update set token_hash = excluded.token_hash, rotated_at = now();

create or replace function public.crm_export_booked(p_token text)
returns table (client text, entity text, month text, amount numeric)
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if p_token is null
     or encode(extensions.digest(p_token, 'sha256'), 'hex') is distinct from (select t.token_hash from crm_link.token t where t.id = 1) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
  with r as (
    select e,
           coalesce(
             case when (e ->> 'invoiceDate') ~ '^\d{4}-\d{2}' then left(e ->> 'invoiceDate', 7) end,
             case when (e ->> 'invoiceMonth') ~* '^[A-Za-z]{3,9}\s+\d{4}$'
                  then to_char(to_date('1 ' || (e ->> 'invoiceMonth'), 'DD Mon YYYY'), 'YYYY-MM') end,
             case when (e ->> 'invoiceMonth') ~ '^\d{4}-\d{2}' then left(e ->> 'invoiceMonth', 7) end
           ) as ym
    from public.forecast_data f, jsonb_array_elements(f.ar_fcst) e
    where f.id = 1
  )
  select coalesce(r.e ->> 'client', 'Unknown')::text,
         upper(coalesce(r.e ->> 'entity', 'BH'))::text,
         r.ym::text,
         round(sum(coalesce(nullif(r.e ->> 'usdValue', '')::numeric, 0)), 2)
  from r
  where r.ym is not null
  group by 1, 2, 3
  order by 1, 3;
end $$;
revoke all on function public.crm_export_booked(text) from public, authenticated;
grant execute on function public.crm_export_booked(text) to anon;   -- the token is the gate

-- Check (should list the CRM's view of 2027):
--   select left(month,4) yr, sum(amount) from public.crm_export_booked('__TOKEN__') group by 1;
