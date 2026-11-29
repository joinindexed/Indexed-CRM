-- Indexed CRM ↔ FP&A link, part 2 of 2. Run in the **CRM** Supabase project (indexed-crm), after part 1.
--
-- Every hour (at :17) the CRM calls FP&A's crm_export_booked(token) and refreshes public.fpa_booked.
-- Uses FP&A's public anon key + the shared token, so the CRM never holds an FP&A service key.
-- Each run is logged in crm_private.sync_log.
--
-- Replace __FPA_ANON_KEY__ and __TOKEN__ (the filled-in copy Karan has is ready to run).
-- Stop the sync:  select cron.unschedule('crm-sync-fpa');

create extension if not exists http with schema extensions;
create extension if not exists pg_cron;

create schema if not exists crm_private;
revoke all on schema crm_private from public, anon, authenticated;

create table if not exists crm_private.fpa_link (
  id       int primary key check (id = 1),
  url      text not null,
  anon_key text not null,
  token    text not null
);
insert into crm_private.fpa_link (id, url, anon_key, token)
values (1, 'https://njtrqjcrqjzmspowkzax.supabase.co', '__FPA_ANON_KEY__', '__TOKEN__')
on conflict (id) do update set url = excluded.url, anon_key = excluded.anon_key, token = excluded.token;

create table if not exists crm_private.sync_log (
  at    timestamptz not null default now(),
  ok    boolean not null,
  rows  int,
  total numeric,
  msg   text
);

create or replace function crm_private.sync_fpa()
returns text language plpgsql security definer set search_path = public, extensions as $$
declare
  l     crm_private.fpa_link;
  resp  extensions.http_response;
  body  jsonb;
  stamp timestamptz := clock_timestamp();
  n     int;
  tot   numeric;
begin
  select * into l from crm_private.fpa_link where id = 1;
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '20');
  resp := extensions.http((
    'POST',
    l.url || '/rest/v1/rpc/crm_export_booked',
    array[extensions.http_header('apikey', l.anon_key), extensions.http_header('Authorization', 'Bearer ' || l.anon_key)],
    'application/json',
    json_build_object('p_token', l.token)::text
  )::extensions.http_request);

  if resp.status <> 200 then
    insert into crm_private.sync_log (ok, msg) values (false, 'FP&A HTTP ' || resp.status || ': ' || left(resp.content, 300));
    return 'error: FP&A HTTP ' || resp.status;
  end if;

  body := resp.content::jsonb;
  n := coalesce(jsonb_array_length(body), 0);
  if n = 0 then                                   -- never wipe the copy because FP&A returned nothing
    insert into crm_private.sync_log (ok, msg) values (false, 'FP&A returned no rows; kept the previous copy');
    return 'error: empty';
  end if;

  insert into public.fpa_booked (client, entity, month, amount, synced_at)
  select x ->> 'client', x ->> 'entity', x ->> 'month', (x ->> 'amount')::numeric, stamp
  from jsonb_array_elements(body) x
  on conflict (client, entity, month) do update set amount = excluded.amount, synced_at = excluded.synced_at;

  delete from public.fpa_booked where synced_at < stamp;   -- rows FP&A no longer has

  select sum((x ->> 'amount')::numeric) into tot from jsonb_array_elements(body) x;
  insert into crm_private.sync_log (ok, rows, total, msg) values (true, n, tot, 'ok');
  return 'ok: ' || n || ' client-months';
exception when others then
  insert into crm_private.sync_log (ok, msg) values (false, sqlerrm);
  return 'error: ' || sqlerrm;
end $$;
revoke all on function crm_private.sync_fpa() from public, anon, authenticated;

-- Hourly schedule (re-running this file just updates it).
select cron.schedule('crm-sync-fpa', '17 * * * *', 'select crm_private.sync_fpa()');

-- First run now, then show the result.
select crm_private.sync_fpa() as result;
select left(month, 4) as year, count(*) as client_months, sum(amount) as booked from public.fpa_booked group by 1 order by 1;
