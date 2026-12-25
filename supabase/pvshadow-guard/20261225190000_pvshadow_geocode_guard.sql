-- PVSHADOW geocoding admission control (rate limits and daily budget).
--
-- One function, pvshadow_guard.admit_request(client_hash), decides before every
-- external geocoding request whether it may run. It enforces per-client limits
-- (10 per minute, 40 per hour, 100 per 24 hours) and a global budget of 250
-- external requests per calendar day (Europe/Berlin). The budget unit is
-- reserved atomically before the external request and is never refunded, so a
-- retry always needs a new admission.
--
-- Access model:
--   * Schema pvshadow_guard is private: not exposed through the Data API and
--     not usable by anon, authenticated or service_role.
--   * pvshadow_guard_owner (NOLOGIN) owns the schema, tables and functions. It
--     has no other privileges in this database.
--   * pvshadow_guard_client is the only caller. It may use the schema and
--     execute admit_request, nothing else in this schema. It is created
--     NOLOGIN; LOGIN and a password are set outside version control per
--     environment. It is never given the service-role key.
--   * Limits are constants in the function body. Callers cannot choose an
--     environment, budget or limit: each environment has its own database.
--
-- Personal data: client_hash is an HMAC-SHA-256 of the client IP address (IPv6
-- reduced to its /64 prefix) under a server secret. It is pseudonymous personal
-- data. Rows are kept only as long as the longest window (24 hours) and are
-- deleted on access and by the hourly pg_cron job below.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'pvshadow_guard_owner') then
    create role pvshadow_guard_owner nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'pvshadow_guard_client') then
    create role pvshadow_guard_client nologin noinherit;
  end if;
end
$$;

-- The migration role (postgres) must be able to act as the owner to create
-- objects in its name. SET without INHERIT: postgres does not gain its
-- privileges. The role is named explicitly: a CURRENT_USER/SESSION_USER role
-- spec in GRANT crashes the server process with the Supabase role hooks
-- (observed locally on Postgres 17.6).
grant pvshadow_guard_owner to postgres with inherit false, set true;

alter role pvshadow_guard_client connection limit 20;
alter role pvshadow_guard_client set statement_timeout = '3s';
alter role pvshadow_guard_client set lock_timeout = '2s';
alter role pvshadow_guard_client set idle_in_transaction_session_timeout = '5s';

create schema pvshadow_guard authorization pvshadow_guard_owner;
revoke all on schema pvshadow_guard from public;

set local role pvshadow_guard_owner;

create table pvshadow_guard.client_requests (
  client_hash bytea not null check (octet_length(client_hash) = 32),
  requested_at timestamptz not null default now()
);
create index client_requests_client_time
  on pvshadow_guard.client_requests (client_hash, requested_at);
create index client_requests_time
  on pvshadow_guard.client_requests (requested_at);

create table pvshadow_guard.daily_budget (
  budget_day date primary key,
  reserved integer not null check (reserved >= 0)
);

alter table pvshadow_guard.client_requests enable row level security;
alter table pvshadow_guard.daily_budget enable row level security;
revoke all on all tables in schema pvshadow_guard from public;

create function pvshadow_guard.admit_request(p_client_hash bytea)
returns table (outcome text, retry_after_seconds integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_per_minute constant integer := 10;
  c_per_hour constant integer := 40;
  c_per_day constant integer := 100;
  c_global_per_day constant integer := 250;
  v_now timestamptz := now();
  v_day date := (now() at time zone 'Europe/Berlin')::date;
  v_minute integer;
  v_hour integer;
  v_daycount integer;
  v_retry integer := 0;
  v_reserved integer;
begin
  if p_client_hash is null or octet_length(p_client_hash) <> 32 then
    raise exception 'invalid client hash' using errcode = '22023';
  end if;

  -- Serialise admissions of one client; different clients run in parallel.
  perform pg_advisory_xact_lock(
    hashtext('pvshadow_guard.client'),
    hashtext(encode(p_client_hash, 'hex'))
  );

  delete from pvshadow_guard.client_requests r
   where r.client_hash = p_client_hash
     and r.requested_at <= v_now - interval '24 hours';

  -- Bounded opportunistic purge of other expired rows.
  delete from pvshadow_guard.client_requests r
   where r.ctid in (
     select x.ctid from pvshadow_guard.client_requests x
      where x.requested_at <= v_now - interval '24 hours'
      limit 200
   );

  select count(*) filter (where r.requested_at > v_now - interval '1 minute'),
         count(*) filter (where r.requested_at > v_now - interval '1 hour'),
         count(*)
    into v_minute, v_hour, v_daycount
    from pvshadow_guard.client_requests r
   where r.client_hash = p_client_hash;

  if v_minute >= c_per_minute then
    select greatest(v_retry, ceil(extract(epoch from (min(r.requested_at) + interval '1 minute' - v_now)))::integer)
      into v_retry
      from pvshadow_guard.client_requests r
     where r.client_hash = p_client_hash
       and r.requested_at > v_now - interval '1 minute';
  end if;
  if v_hour >= c_per_hour then
    select greatest(v_retry, ceil(extract(epoch from (min(r.requested_at) + interval '1 hour' - v_now)))::integer)
      into v_retry
      from pvshadow_guard.client_requests r
     where r.client_hash = p_client_hash
       and r.requested_at > v_now - interval '1 hour';
  end if;
  if v_daycount >= c_per_day then
    select greatest(v_retry, ceil(extract(epoch from (min(r.requested_at) + interval '24 hours' - v_now)))::integer)
      into v_retry
      from pvshadow_guard.client_requests r
     where r.client_hash = p_client_hash;
  end if;
  if v_minute >= c_per_minute or v_hour >= c_per_hour or v_daycount >= c_per_day then
    return query select 'client_limited'::text, greatest(v_retry, 1);
    return;
  end if;

  -- Atomic reservation: the conditional upsert locks the day row, so the
  -- global count can never exceed c_global_per_day under concurrency.
  insert into pvshadow_guard.daily_budget as b (budget_day, reserved)
  values (v_day, 1)
  on conflict (budget_day) do update
     set reserved = b.reserved + 1
   where b.reserved < c_global_per_day
  returning b.reserved into v_reserved;

  if v_reserved is null then
    return query select
      'budget_exhausted'::text,
      greatest(1, ceil(extract(epoch from (((v_day + 1)::timestamp at time zone 'Europe/Berlin') - v_now)))::integer);
    return;
  end if;

  insert into pvshadow_guard.client_requests (client_hash, requested_at)
  values (p_client_hash, v_now);

  return query select 'admitted'::text, 0;
end
$$;

create function pvshadow_guard.purge_expired()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clients integer;
  v_days integer;
begin
  delete from pvshadow_guard.client_requests r
   where r.requested_at <= now() - interval '24 hours';
  get diagnostics v_clients = row_count;
  delete from pvshadow_guard.daily_budget b
   where b.budget_day < (now() at time zone 'Europe/Berlin')::date - 90;
  get diagnostics v_days = row_count;
  return v_clients + v_days;
end
$$;

revoke all on function pvshadow_guard.admit_request(bytea) from public;
revoke all on function pvshadow_guard.purge_expired() from public;

grant usage on schema pvshadow_guard to pvshadow_guard_client;
grant execute on function pvshadow_guard.admit_request(bytea) to pvshadow_guard_client;
-- The scheduled purge runs as postgres, the owner of the cron job.
grant usage on schema pvshadow_guard to postgres;
grant execute on function pvshadow_guard.purge_expired() to postgres;

reset role;

-- Hourly deletion of expired rate-limit records. Required: the migration fails
-- if pg_cron is unavailable rather than silently keeping personal data longer.
create extension if not exists pg_cron;
select cron.schedule(
  'pvshadow-guard-purge',
  '23 * * * *',
  'select pvshadow_guard.purge_expired()'
);
