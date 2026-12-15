-- Speicherwert B11 server groundwork: simulation build pinning and block lease.
--
-- 1. Build pinning. Floating-point results of the operating-year simulation
--    differ between build pipelines (same commit: Next production bundle vs
--    vite-node, local arm64 vs Vercel x64; up to ~7e-11 kWh, see
--    docs/internal/speicherwert-model.md §8c). A ledger must therefore come
--    from one build. Every job records the simulation build id that created
--    it (`job_input.simulation.buildId`, so it is part of the job identity
--    `job_input_sha256`, and the column `simulation_build_id`). Ledger writes,
--    block leases and finalization of an unfinished job require the same
--    build id and raise PVN_SPEICHERWERT_BUILD_CHANGED otherwise; nothing is
--    written. A completed job is build-independent: it can be loaded and
--    repriced from its stored ledger by any build.
--    Jobs created before this migration have no build id (null) and can never
--    be continued; they must be started again.
--
-- 2. Block lease. One operating-year block per job at a time, across tabs and
--    server instances. acquire_speicherwert_block hands out the next missing
--    window (sequential: years 1–5, then 6–10, then 11–15) under a lease token
--    with an expiry; header and year writes require the current lease token and
--    a year inside the leased window. A second request gets `busy`. An
--    interrupted request (process killed, no release) blocks the job only
--    until the lease expires; the holder renews it while it computes.
--    Lease times use clock_timestamp() (wall clock, not transaction start).
--
-- Local only: applied with `supabase migration up --local`. Production rollout
-- is a separate step (supabase/README.md).

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------

alter table private.speicherwert_jobs
  add column simulation_build_id text,
  add column block_lease_token uuid,
  add column block_lease_operating_years integer[],
  add column block_lease_expires_at timestamptz;

alter table private.speicherwert_jobs
  add constraint speicherwert_jobs_simulation_build_id
    check (simulation_build_id is null
           or simulation_build_id ~ '^[A-Za-z0-9][A-Za-z0-9._:+/-]{0,199}$'),
  add constraint speicherwert_jobs_block_lease
    check (
      (block_lease_token is null and block_lease_operating_years is null
        and block_lease_expires_at is null)
      or
      (block_lease_token is not null and block_lease_expires_at is not null
        and cardinality(block_lease_operating_years) between 1 and 15
        and status = 'pending')
    );

comment on column private.speicherwert_jobs.simulation_build_id is
  'Simulation build that created the job (equals job_input.simulation.buildId). Ledger rows of a pending job may only be written by this build. Null: created before build pinning; never continued.';
comment on column private.speicherwert_jobs.block_lease_token is
  'Token of the request currently computing a block of this job (with block_lease_operating_years and block_lease_expires_at). Never returned to clients.';

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Unfinished jobs are pinned to their build. Completed jobs are not checked.
create or replace function private.speicherwert_require_build(
  p_job private.speicherwert_jobs,
  p_simulation_build_id text
)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_job.status = 'pending'
     and (p_job.simulation_build_id is null
          or p_job.simulation_build_id is distinct from p_simulation_build_id) then
    raise exception 'PVN_SPEICHERWERT_BUILD_CHANGED' using errcode = '22023';
  end if;
end;
$$;

revoke all on function private.speicherwert_require_build(private.speicherwert_jobs, text)
  from public, anon, authenticated, service_role;

-- Ledger writes of a pending job need the current lease token; year writes
-- also need the year to be inside the leased window. An expired lease that no
-- other request has taken over is still honoured (the content is insert-once
-- and comes from the pinned build); once another request acquires the job,
-- the old token is refused.
create or replace function private.speicherwert_require_lease(
  p_job private.speicherwert_jobs,
  p_block_token uuid,
  p_operating_year integer
)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_job.status <> 'pending' then
    raise exception 'PVN_SPEICHERWERT_JOB_COMPLETE' using errcode = '22023';
  end if;
  if p_block_token is null or p_job.block_lease_token is distinct from p_block_token then
    raise exception 'PVN_SPEICHERWERT_LEASE_LOST' using errcode = '22023';
  end if;
  if p_operating_year is not null
     and not (p_operating_year = any (p_job.block_lease_operating_years)) then
    raise exception 'PVN_SPEICHERWERT_LEASE_YEAR' using errcode = '22023';
  end if;
end;
$$;

revoke all on function private.speicherwert_require_lease(private.speicherwert_jobs, uuid, integer)
  from public, anon, authenticated, service_role;

-- First operating-year window (chunk_operating_years wide, in order) that is
-- not fully stored; null when every year is present.
create or replace function private.speicherwert_next_window(p_job private.speicherwert_jobs)
returns integer[]
language plpgsql
stable
set search_path = ''
as $$
declare
  v_n integer := cardinality(p_job.operating_years);
  v_chunk integer := p_job.chunk_operating_years;
  v_window integer[];
begin
  for i in 0 .. ((v_n + v_chunk - 1) / v_chunk) - 1 loop
    v_window := p_job.operating_years[i * v_chunk + 1 : least((i + 1) * v_chunk, v_n)];
    if exists (
      select 1 from unnest(v_window) as w(year)
       where not exists (
         select 1 from private.speicherwert_ledger_years as ly
          where ly.job_id = p_job.id and ly.operating_year = w.year
       )
    ) then
      return v_window;
    end if;
  end loop;
  return null;
end;
$$;

revoke all on function private.speicherwert_next_window(private.speicherwert_jobs)
  from public, anon, authenticated, service_role;

-- Job summary: adds the build id and the (token-free) lease state.
create or replace function private.speicherwert_job_json(p_job private.speicherwert_jobs)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'job_id', p_job.id,
    'format_version', p_job.format_version,
    'status', p_job.status,
    'source_calculation_id', p_job.source_calculation_id,
    'job_input', p_job.job_input,
    'job_input_sha256', p_job.job_input_sha256,
    'source_reuse_policy_id', p_job.source_reuse_policy_id,
    'source_result_schema_version', p_job.source_result_schema_version,
    'source_battery_model_version', p_job.source_battery_model_version,
    'source_zero_storage_baseline_version', p_job.source_zero_storage_baseline_version,
    'source_ev_first', p_job.source_ev_first,
    'source_input', p_job.source_input,
    'source_household_load_pipeline', p_job.source_household_load_pipeline,
    'source_snapshot_sha256', p_job.source_snapshot_sha256,
    'battery_model_version', p_job.battery_model_version,
    'zero_storage_baseline_version', p_job.zero_storage_baseline_version,
    'simulation_build_id', p_job.simulation_build_id,
    'pv_source', p_job.pv_source,
    'pv_format_version', p_job.pv_format_version,
    'pv_sha256', p_job.pv_sha256,
    'header_content_sha256', p_job.header_content_sha256,
    'ledger_years', coalesce((
      select jsonb_agg(ly.operating_year order by ly.operating_year)
        from private.speicherwert_ledger_years as ly
       where ly.job_id = p_job.id
    ), '[]'::jsonb),
    'block_lease_operating_years', to_jsonb(p_job.block_lease_operating_years),
    'block_lease_expires_at', p_job.block_lease_expires_at,
    'ledger_sha256', p_job.ledger_sha256,
    'validation', p_job.validation,
    'created_at', p_job.created_at,
    'completed_at', p_job.completed_at
  );
$$;

revoke all on function private.speicherwert_job_json(private.speicherwert_jobs)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- create_speicherwert_job: unchanged except the required build id
-- (job_input.simulation.buildId), recorded in simulation_build_id.
-- ---------------------------------------------------------------------------

create or replace function public.create_speicherwert_job(
  p_user_id uuid,
  p_source_calculation_id uuid,
  p_job_input jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := p_user_id;
  v_calc public.calculations;
  v_assess jsonb;
  v_sim jsonb;
  v_pv jsonb;
  v_pipeline jsonb;
  v_caps jsonb;
  v_cap numeric;
  v_prev numeric := null;
  v_caps_array numeric[] := '{}';
  v_reserve numeric;
  v_chunk integer;
  v_build text;
  v_source_pv_sha text;
  v_pv_source text;
  v_job_sha text;
  v_job private.speicherwert_jobs;
  v_created boolean := false;
  v_provenance jsonb;
begin
  perform private.speicherwert_require_server(p_user_id);

  -- FOR SHARE: the source cannot change between the checks and the copy.
  select * into v_calc
    from public.calculations
   where id = p_source_calculation_id
     and user_id = v_user
   for share;
  if not found then
    raise exception 'PVN_SPEICHERWERT_NOT_FOUND' using errcode = '42501';
  end if;
  if v_calc.product_key <> 'speicher_grenze' then
    raise exception 'PVN_SPEICHERWERT_SOURCE_INVALID' using errcode = '22023';
  end if;

  -- Provenance (B11), checked before any other source rule.
  v_provenance := private.calculation_provenance_assess(v_calc.id);
  if v_provenance ->> 'status' = 'missing' then
    raise exception 'PVN_SPEICHERWERT_SOURCE_PROVENANCE_MISSING' using errcode = '22023';
  end if;
  if v_provenance ->> 'status' is distinct from 'valid' then
    raise exception 'PVN_SPEICHERWERT_SOURCE_PROVENANCE_MISMATCH' using errcode = '22023';
  end if;

  v_assess := private.speicherwert_assess_source(
    v_calc.input, v_calc.result_snapshot,
    v_calc.result_schema_version, v_calc.battery_model_version
  );

  v_pipeline := v_calc.result_snapshot -> 'householdLoadPipeline';
  if jsonb_typeof(v_pipeline) is distinct from 'string' then
    raise exception 'PVN_SPEICHERWERT_SOURCE_INVALID' using errcode = '22023';
  end if;

  if jsonb_typeof(p_job_input) is distinct from 'object'
     or octet_length(p_job_input::text) > 131072
     or p_job_input -> 'formatVersion' is distinct from '"speicherwert-job-input/v1"'::jsonb
     or p_job_input ->> 'sourceCalculationId' is distinct from p_source_calculation_id::text
     or p_job_input -> 'sourceReusePolicyId' is distinct from '"speicherwert-source-reuse/v1"'::jsonb
     or jsonb_typeof(p_job_input -> 'scenario') is distinct from 'object'
     or jsonb_typeof(p_job_input -> 'simulation') is distinct from 'object'
     or jsonb_typeof(p_job_input -> 'pv') is distinct from 'object' then
    raise exception 'PVN_SPEICHERWERT_JOB_INPUT' using errcode = '22023';
  end if;

  if p_job_input -> 'scenario' -> 'sourceInput' is distinct from v_calc.input
     or p_job_input -> 'scenario' -> 'householdLoadPipeline' is distinct from v_pipeline then
    raise exception 'PVN_SPEICHERWERT_SOURCE_CHANGED' using errcode = '22023';
  end if;

  v_sim := p_job_input -> 'simulation';
  if v_sim ->> 'batteryModelVersion' is distinct from v_calc.battery_model_version
     or v_sim -> 'zeroStorageBaselineVersion' is distinct from '"zero-storage-baseline/v2"'::jsonb
     or v_sim -> 'operatingYears' is distinct from '[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15]'::jsonb
     or v_sim -> 'weatherYears' is distinct from
          '[2006,2007,2008,2009,2010,2011,2012,2013,2014,2015,2016,2017,2018,2019,2020]'::jsonb
     or jsonb_typeof(v_sim -> 'buildId') is distinct from 'string'
     or jsonb_typeof(v_sim -> 'capacityCurveId') is distinct from 'string'
     or jsonb_typeof(v_sim -> 'capacitySampling') is distinct from 'string'
     or jsonb_typeof(v_sim -> 'backupReserveKwh') is distinct from 'number'
     or jsonb_typeof(v_sim -> 'chunkOperatingYears') is distinct from 'number'
     or jsonb_typeof(v_sim -> 'nominalCapacitiesKwh') is distinct from 'array' then
    raise exception 'PVN_SPEICHERWERT_JOB_INPUT' using errcode = '22023';
  end if;

  v_build := v_sim ->> 'buildId';
  if v_build !~ '^[A-Za-z0-9][A-Za-z0-9._:+/-]{0,199}$' then
    raise exception 'PVN_SPEICHERWERT_JOB_INPUT' using errcode = '22023';
  end if;

  v_reserve := (v_sim ->> 'backupReserveKwh')::numeric;
  if v_reserve < 0 then
    raise exception 'PVN_SPEICHERWERT_JOB_INPUT' using errcode = '22023';
  end if;
  if (v_sim ->> 'chunkOperatingYears') !~ '^[0-9]+$' then
    raise exception 'PVN_SPEICHERWERT_JOB_INPUT' using errcode = '22023';
  end if;
  v_chunk := (v_sim ->> 'chunkOperatingYears')::integer;
  if v_chunk < 1 or v_chunk > 15 then
    raise exception 'PVN_SPEICHERWERT_JOB_INPUT' using errcode = '22023';
  end if;

  v_caps := v_sim -> 'nominalCapacitiesKwh';
  if jsonb_array_length(v_caps) < 1 or jsonb_array_length(v_caps) > 64 then
    raise exception 'PVN_SPEICHERWERT_JOB_INPUT' using errcode = '22023';
  end if;
  for v_cap in
    select e.value::text::numeric
      from jsonb_array_elements(v_caps) with ordinality as e(value, n)
     where jsonb_typeof(e.value) = 'number'
     order by e.n
  loop
    if v_cap <= 0 or (v_prev is not null and v_cap <= v_prev) then
      raise exception 'PVN_SPEICHERWERT_JOB_INPUT' using errcode = '22023';
    end if;
    v_prev := v_cap;
    v_caps_array := v_caps_array || v_cap;
  end loop;
  if cardinality(v_caps_array) <> jsonb_array_length(v_caps) then
    raise exception 'PVN_SPEICHERWERT_JOB_INPUT' using errcode = '22023';
  end if;

  v_pv := p_job_input -> 'pv';
  v_pv_source := v_pv ->> 'source';
  select weather.sha256 into v_source_pv_sha
    from private.calculation_pv_weather as weather
   where weather.calculation_id = v_calc.id
     and weather.format_version = 'speicher-grenze-pv-weather/v1'
   for share;
  if v_source_pv_sha is null then
    raise exception 'PVN_SPEICHERWERT_SOURCE_PV_MISSING' using errcode = '22023';
  end if;
  if v_pv_source is distinct from 'source-calculation'
     or v_pv ->> 'sha256' is distinct from v_source_pv_sha then
    raise exception 'PVN_SPEICHERWERT_PV_SOURCE' using errcode = '22023';
  end if;

  -- The build id is part of p_job_input, hence of the job identity.
  v_job_sha := encode(extensions.digest(p_job_input::text, 'sha256'), 'hex');

  insert into private.speicherwert_jobs (
    user_id, source_calculation_id, job_input, job_input_sha256,
    source_reuse_policy_id, source_result_schema_version,
    source_battery_model_version, source_zero_storage_baseline_version,
    source_ev_first, source_input, source_household_load_pipeline,
    source_snapshot_sha256,
    battery_model_version, zero_storage_baseline_version,
    capacity_curve_id, capacity_sampling, backup_reserve_kwh,
    nominal_capacities_kwh, operating_years, weather_years,
    chunk_operating_years, pv_source, pv_sha256, simulation_build_id
  )
  values (
    v_user, v_calc.id, p_job_input, v_job_sha,
    'speicherwert-source-reuse/v1', v_calc.result_schema_version,
    v_calc.battery_model_version, v_assess ->> 'zero_storage_baseline_version',
    (v_assess ->> 'ev_first')::boolean, v_calc.input, v_pipeline #>> '{}',
    encode(extensions.digest(v_calc.result_snapshot::text, 'sha256'), 'hex'),
    v_calc.battery_model_version, 'zero-storage-baseline/v2',
    v_sim ->> 'capacityCurveId', v_sim ->> 'capacitySampling', v_reserve,
    v_caps_array, array[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15],
    array[2006,2007,2008,2009,2010,2011,2012,2013,2014,2015,2016,2017,2018,2019,2020],
    v_chunk, v_pv_source, v_source_pv_sha, v_build
  )
  on conflict (user_id, source_calculation_id, job_input_sha256) do nothing
  returning * into v_job;

  if found then
    v_created := true;
  else
    select * into v_job
      from private.speicherwert_jobs
     where user_id = v_user
       and source_calculation_id = v_calc.id
       and job_input_sha256 = v_job_sha;
  end if;

  return private.speicherwert_job_json(v_job) || jsonb_build_object('created', v_created);
end;
$$;

comment on function public.create_speicherwert_job(uuid, uuid, jsonb) is
  'Server-only. Creates (or returns the identical existing) Speicherwert job for a source calculation owned by p_user_id (verified by the server). Requires a valid source provenance record and a simulation build id, enforces source reuse policy v1 and pins the stored source PV. Same source + same build + same parameters = same job.';

-- ---------------------------------------------------------------------------
-- Block lease
-- ---------------------------------------------------------------------------

create or replace function public.acquire_speicherwert_block(
  p_user_id uuid,
  p_job_id uuid,
  p_simulation_build_id text,
  p_block_token uuid,
  p_lease_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job private.speicherwert_jobs;
  v_window integer[];
  v_now timestamptz := clock_timestamp();
begin
  v_job := private.speicherwert_server_job(p_user_id, p_job_id);
  if v_job.status = 'complete' then
    return jsonb_build_object('status', 'complete');
  end if;
  perform private.speicherwert_require_build(v_job, p_simulation_build_id);
  if p_block_token is null or p_lease_seconds is null
     or p_lease_seconds < 1 or p_lease_seconds > 900 then
    raise exception 'PVN_SPEICHERWERT_LEASE' using errcode = '22023';
  end if;

  if v_job.block_lease_token is not null
     and v_job.block_lease_token <> p_block_token
     and v_job.block_lease_expires_at > v_now then
    return jsonb_build_object(
      'status', 'busy',
      'operating_years', to_jsonb(v_job.block_lease_operating_years),
      'lease_expires_in_seconds',
        ceil(extract(epoch from (v_job.block_lease_expires_at - v_now)))::integer
    );
  end if;

  v_window := private.speicherwert_next_window(v_job);
  if v_window is null then
    update private.speicherwert_jobs
       set block_lease_token = null,
           block_lease_operating_years = null,
           block_lease_expires_at = null
     where id = v_job.id;
    return jsonb_build_object('status', 'all-years-present');
  end if;

  update private.speicherwert_jobs
     set block_lease_token = p_block_token,
         block_lease_operating_years = v_window,
         block_lease_expires_at = v_now + make_interval(secs => p_lease_seconds)
   where id = v_job.id;

  return jsonb_build_object(
    'status', 'acquired',
    'operating_years', to_jsonb(v_window),
    'taken_over', v_job.block_lease_token is not null and v_job.block_lease_token <> p_block_token
  );
end;
$$;

comment on function public.acquire_speicherwert_block(uuid, uuid, text, uuid, integer) is
  'Server-only. Leases the next missing operating-year window of a pending job to p_block_token for p_lease_seconds (1–900). Returns acquired (with the window), busy (another active lease), all-years-present or complete. Different build on a pending job: PVN_SPEICHERWERT_BUILD_CHANGED.';

create or replace function public.renew_speicherwert_block(
  p_user_id uuid,
  p_job_id uuid,
  p_block_token uuid,
  p_lease_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job private.speicherwert_jobs;
begin
  v_job := private.speicherwert_server_job(p_user_id, p_job_id);
  perform private.speicherwert_require_lease(v_job, p_block_token, null);
  if p_lease_seconds is null or p_lease_seconds < 1 or p_lease_seconds > 900 then
    raise exception 'PVN_SPEICHERWERT_LEASE' using errcode = '22023';
  end if;
  update private.speicherwert_jobs
     set block_lease_expires_at = clock_timestamp() + make_interval(secs => p_lease_seconds)
   where id = v_job.id;
  return jsonb_build_object('status', 'renewed');
end;
$$;

comment on function public.renew_speicherwert_block(uuid, uuid, uuid, integer) is
  'Server-only. Extends the lease held by p_block_token. Lost lease (taken over, released or job complete): PVN_SPEICHERWERT_LEASE_LOST / PVN_SPEICHERWERT_JOB_COMPLETE.';

create or replace function public.release_speicherwert_block(
  p_user_id uuid,
  p_job_id uuid,
  p_block_token uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job private.speicherwert_jobs;
begin
  v_job := private.speicherwert_server_job(p_user_id, p_job_id);
  if p_block_token is null or v_job.block_lease_token is distinct from p_block_token then
    return jsonb_build_object('released', false);
  end if;
  update private.speicherwert_jobs
     set block_lease_token = null,
         block_lease_operating_years = null,
         block_lease_expires_at = null
   where id = v_job.id;
  return jsonb_build_object('released', true);
end;
$$;

comment on function public.release_speicherwert_block(uuid, uuid, uuid) is
  'Server-only. Releases the lease if p_block_token still holds it; otherwise a no-op.';

-- ---------------------------------------------------------------------------
-- Ledger writes: build + lease checked first (new signatures).
-- ---------------------------------------------------------------------------

drop function public.store_speicherwert_ledger_header(uuid, uuid, text, text, text, text, integer);
drop function public.store_speicherwert_ledger_year(uuid, uuid, integer, text, text, text, text, integer, text, text);
drop function public.finalize_speicherwert_job(uuid, uuid, text, jsonb);

create function public.store_speicherwert_ledger_header(
  p_user_id uuid,
  p_job_id uuid,
  p_simulation_build_id text,
  p_block_token uuid,
  p_format_version text,
  p_payload_base64 text,
  p_sha256 text,
  p_content_sha256 text,
  p_uncompressed_bytes integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job private.speicherwert_jobs;
  v_payload bytea;
  v_content text;
begin
  v_job := private.speicherwert_server_job(p_user_id, p_job_id);
  perform private.speicherwert_require_build(v_job, p_simulation_build_id);
  perform private.speicherwert_require_lease(v_job, p_block_token, null);
  if p_format_version is distinct from 'speicherwert-ledger-header/v1' then
    raise exception 'PVN_SPEICHERWERT_FORMAT' using errcode = '22023';
  end if;
  if p_uncompressed_bytes is null
     or p_uncompressed_bytes < 1 or p_uncompressed_bytes > 1048576 then
    raise exception 'PVN_SPEICHERWERT_HEADER' using errcode = '22023';
  end if;
  v_content := private.speicherwert_check_content_sha(p_content_sha256);
  v_payload := private.speicherwert_decode_payload(p_payload_base64, p_sha256, 262144);

  if v_job.header_content_sha256 is not null then
    if v_job.header_content_sha256 = v_content then
      return jsonb_build_object('job_id', v_job.id, 'content_sha256', v_content,
                                'status', 'unchanged');
    end if;
    raise exception 'PVN_SPEICHERWERT_CONFLICT' using errcode = '22023';
  end if;

  update private.speicherwert_jobs
     set header_format_version = p_format_version,
         header_payload = v_payload,
         header_sha256 = lower(p_sha256),
         header_content_sha256 = v_content,
         header_uncompressed_bytes = p_uncompressed_bytes
   where id = v_job.id;

  return jsonb_build_object('job_id', v_job.id, 'content_sha256', v_content,
                            'status', 'stored');
end;
$$;

comment on function public.store_speicherwert_ledger_header(uuid, uuid, text, uuid, text, text, text, text, integer) is
  'Server-only. Stores the ledger header once (pinned build and current block lease required). Same content again: no-op. Different content: PVN_SPEICHERWERT_CONFLICT.';

create function public.store_speicherwert_ledger_year(
  p_user_id uuid,
  p_job_id uuid,
  p_simulation_build_id text,
  p_block_token uuid,
  p_operating_year integer,
  p_format_version text,
  p_payload_base64 text,
  p_sha256 text,
  p_content_sha256 text,
  p_uncompressed_bytes integer,
  p_header_content_sha256 text,
  p_pv_sha256 text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job private.speicherwert_jobs;
  v_payload bytea;
  v_content text;
  v_existing text;
begin
  v_job := private.speicherwert_server_job(p_user_id, p_job_id);
  perform private.speicherwert_require_build(v_job, p_simulation_build_id);
  if p_operating_year is null or not (p_operating_year = any (v_job.operating_years)) then
    raise exception 'PVN_SPEICHERWERT_YEAR' using errcode = '22023';
  end if;
  perform private.speicherwert_require_lease(v_job, p_block_token, p_operating_year);
  if lower(coalesce(p_pv_sha256, '')) is distinct from v_job.pv_sha256 then
    raise exception 'PVN_SPEICHERWERT_PV_MISMATCH' using errcode = '22023';
  end if;
  if v_job.header_content_sha256 is null then
    raise exception 'PVN_SPEICHERWERT_HEADER_MISSING' using errcode = '22023';
  end if;
  if lower(coalesce(p_header_content_sha256, '')) is distinct from v_job.header_content_sha256 then
    raise exception 'PVN_SPEICHERWERT_HEADER_MISMATCH' using errcode = '22023';
  end if;
  if p_format_version is distinct from 'speicherwert-ledger-year/v1' then
    raise exception 'PVN_SPEICHERWERT_FORMAT' using errcode = '22023';
  end if;
  if p_uncompressed_bytes is null
     or p_uncompressed_bytes < 1 or p_uncompressed_bytes > 4194304 then
    raise exception 'PVN_SPEICHERWERT_HEADER' using errcode = '22023';
  end if;
  v_content := private.speicherwert_check_content_sha(p_content_sha256);
  v_payload := private.speicherwert_decode_payload(p_payload_base64, p_sha256, 1000000);

  select ly.content_sha256 into v_existing
    from private.speicherwert_ledger_years as ly
   where ly.job_id = v_job.id and ly.operating_year = p_operating_year;
  if found then
    -- Same build: a retry must reproduce the stored year exactly.
    if v_existing = v_content then
      return jsonb_build_object('job_id', v_job.id, 'operating_year', p_operating_year,
                                'content_sha256', v_content, 'status', 'unchanged');
    end if;
    raise exception 'PVN_SPEICHERWERT_CONFLICT' using errcode = '22023';
  end if;

  insert into private.speicherwert_ledger_years (
    job_id, operating_year, format_version, payload, sha256, content_sha256,
    uncompressed_bytes, compressed_bytes, header_content_sha256, pv_sha256
  ) values (
    v_job.id, p_operating_year, p_format_version, v_payload, lower(p_sha256),
    v_content, p_uncompressed_bytes, octet_length(v_payload),
    v_job.header_content_sha256, v_job.pv_sha256
  );

  return jsonb_build_object('job_id', v_job.id, 'operating_year', p_operating_year,
                            'content_sha256', v_content, 'status', 'stored');
end;
$$;

comment on function public.store_speicherwert_ledger_year(uuid, uuid, text, uuid, integer, text, text, text, text, integer, text, text) is
  'Server-only. Stores one operating year (pinned build, current block lease covering the year, pinned PV and header required). Same content again: no-op. Different content: PVN_SPEICHERWERT_CONFLICT.';

create function public.finalize_speicherwert_job(
  p_user_id uuid,
  p_job_id uuid,
  p_simulation_build_id text,
  p_ledger_sha256 text,
  p_validation jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job private.speicherwert_jobs;
  v_years integer[];
  v_manifest text;
begin
  v_job := private.speicherwert_server_job(p_user_id, p_job_id);

  if v_job.status = 'complete' then
    if v_job.ledger_sha256 = lower(coalesce(p_ledger_sha256, '')) then
      return private.speicherwert_job_json(v_job) || jsonb_build_object('finalized', false);
    end if;
    raise exception 'PVN_SPEICHERWERT_LEDGER_MISMATCH' using errcode = '22023';
  end if;
  perform private.speicherwert_require_build(v_job, p_simulation_build_id);

  if v_job.header_content_sha256 is null then
    raise exception 'PVN_SPEICHERWERT_INCOMPLETE' using errcode = '22023';
  end if;
  select coalesce(array_agg(ly.operating_year order by ly.operating_year), '{}')
    into v_years
    from private.speicherwert_ledger_years as ly
   where ly.job_id = v_job.id;
  if v_years is distinct from v_job.operating_years then
    raise exception 'PVN_SPEICHERWERT_INCOMPLETE' using errcode = '22023';
  end if;
  if exists (
    select 1 from private.speicherwert_ledger_years as ly
     where ly.job_id = v_job.id
       and (ly.header_content_sha256 <> v_job.header_content_sha256
            or ly.pv_sha256 <> v_job.pv_sha256)
  ) then
    raise exception 'PVN_SPEICHERWERT_LEDGER_MISMATCH' using errcode = '22023';
  end if;

  if jsonb_typeof(p_validation) is distinct from 'object'
     or p_validation -> 'validator' is distinct from '"speicherwert-ledger-validation/v1"'::jsonb
     or p_validation -> 'status' is distinct from '"passed"'::jsonb then
    raise exception 'PVN_SPEICHERWERT_VALIDATION' using errcode = '22023';
  end if;

  v_manifest := private.speicherwert_ledger_manifest_sha(v_job.id);
  if v_manifest is distinct from lower(coalesce(p_ledger_sha256, '')) then
    raise exception 'PVN_SPEICHERWERT_LEDGER_MISMATCH' using errcode = '22023';
  end if;

  -- Every year is stored: any remaining lease is obsolete.
  update private.speicherwert_jobs
     set status = 'complete',
         ledger_sha256 = v_manifest,
         validation = p_validation,
         completed_at = now(),
         block_lease_token = null,
         block_lease_operating_years = null,
         block_lease_expires_at = null
   where id = v_job.id
  returning * into v_job;

  return private.speicherwert_job_json(v_job) || jsonb_build_object('finalized', true);
end;
$$;

comment on function public.finalize_speicherwert_job(uuid, uuid, text, text, jsonb) is
  'Server-only. Marks a pending job of the same simulation build complete when all operating years 1-15, the header and the PV are present and the validated ledger digest matches. Idempotent on complete jobs (any build).';

-- ---------------------------------------------------------------------------
-- Privileges: service_role only.
-- ---------------------------------------------------------------------------

revoke all on function public.acquire_speicherwert_block(uuid, uuid, text, uuid, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.acquire_speicherwert_block(uuid, uuid, text, uuid, integer)
  to service_role;

revoke all on function public.renew_speicherwert_block(uuid, uuid, uuid, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.renew_speicherwert_block(uuid, uuid, uuid, integer)
  to service_role;

revoke all on function public.release_speicherwert_block(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.release_speicherwert_block(uuid, uuid, uuid)
  to service_role;

revoke all on function public.store_speicherwert_ledger_header(uuid, uuid, text, uuid, text, text, text, text, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.store_speicherwert_ledger_header(uuid, uuid, text, uuid, text, text, text, text, integer)
  to service_role;

revoke all on function public.store_speicherwert_ledger_year(uuid, uuid, text, uuid, integer, text, text, text, text, integer, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.store_speicherwert_ledger_year(uuid, uuid, text, uuid, integer, text, text, text, text, integer, text, text)
  to service_role;

revoke all on function public.finalize_speicherwert_job(uuid, uuid, text, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.finalize_speicherwert_job(uuid, uuid, text, text, jsonb)
  to service_role;
