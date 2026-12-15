-- Speicherwert B11 server groundwork, part 2.
--
-- 1. Completed-job reuse across simulation builds. Build pinning (20261215120000)
--    applies to unfinished jobs only. A completed ledger is reused by any
--    later build when the verified source and every calculation input and
--    model version match: the job input without `simulation.buildId`
--    (frozen source input, household-load pipeline, location, battery model
--    version and full spec, zero-storage baseline version, operating and
--    weather years, capacity curve and sampling, reserve, block size,
--    capacities, pinned PV SHA-256) plus the source's EV-first classification
--    and baseline marker. The digest of that input is stored per job
--    (`job_reuse_sha256`). create_speicherwert_job returns the earliest
--    completed match (`reused_completed = true`) instead of creating a job for
--    the current build. The source is verified as before (provenance, policy
--    v1, PV pin) before any lookup.
--
-- 2. Lease fence. Ledger writes now require an unexpired lease
--    (`PVN_SPEICHERWERT_LEASE_EXPIRED`), checked with clock_timestamp() in the
--    write transaction under the job row lock. Together with the token check,
--    at most one request can write at any time, and a second request can only
--    take over after the lease has expired, i.e. when the first request can no
--    longer write. A holder whose lease expired may re-validate with
--    renew_speicherwert_block only while no other request has taken over
--    (token unchanged).
--
-- 3. Readiness probe. speicherwert_server_readiness() (service_role only)
--    lets the server verify, before the calculation flow is enabled, that the
--    Speicherwert migrations are applied and that its service-role credentials
--    work.
--
-- Local only (`supabase migration up --local`); production rollout is a
-- separate step (supabase/README.md, docs/deploy.md).

-- ---------------------------------------------------------------------------
-- Reuse digest
-- ---------------------------------------------------------------------------

alter table private.speicherwert_jobs add column job_reuse_sha256 text;

update private.speicherwert_jobs
   set job_reuse_sha256 = encode(extensions.digest((job_input #- '{simulation,buildId}')::text, 'sha256'), 'hex');

alter table private.speicherwert_jobs
  alter column job_reuse_sha256 set not null,
  add constraint speicherwert_jobs_job_reuse_sha256 check (job_reuse_sha256 ~ '^[0-9a-f]{64}$');

create index speicherwert_jobs_completed_reuse_idx
  on private.speicherwert_jobs (user_id, source_calculation_id, job_reuse_sha256, completed_at)
  where status = 'complete';

comment on column private.speicherwert_jobs.job_reuse_sha256 is
  'SHA-256 of job_input without simulation.buildId: identity of the calculation independent of the simulation build. Completed jobs with the same value are reused by later builds.';

-- ---------------------------------------------------------------------------
-- create_speicherwert_job: completed reuse before the build-specific create.
-- Everything up to the PV pin is unchanged from 20261215120000.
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
  v_reuse_sha text;
  v_job private.speicherwert_jobs;
  v_created boolean := false;
  v_provenance jsonb;
begin
  perform private.speicherwert_require_server(p_user_id);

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

  v_job_sha := encode(extensions.digest(p_job_input::text, 'sha256'), 'hex');
  v_reuse_sha := encode(extensions.digest((p_job_input #- '{simulation,buildId}')::text, 'sha256'), 'hex');

  -- Completed reuse (any build): same verified source, same inputs and model
  -- versions (reuse digest), same EV-first classification and baseline marker.
  select * into v_job
    from private.speicherwert_jobs as j
   where j.user_id = v_user
     and j.source_calculation_id = v_calc.id
     and j.status = 'complete'
     and j.job_reuse_sha256 = v_reuse_sha
     and j.source_ev_first = (v_assess ->> 'ev_first')::boolean
     and j.source_zero_storage_baseline_version is not distinct from (v_assess ->> 'zero_storage_baseline_version')
     and j.battery_model_version = v_calc.battery_model_version
     and j.pv_sha256 = v_source_pv_sha
   order by j.completed_at, j.id
   limit 1;
  if found then
    return private.speicherwert_job_json(v_job)
      || jsonb_build_object('created', false, 'reused_completed', true);
  end if;

  insert into private.speicherwert_jobs (
    user_id, source_calculation_id, job_input, job_input_sha256, job_reuse_sha256,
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
    v_user, v_calc.id, p_job_input, v_job_sha, v_reuse_sha,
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

  return private.speicherwert_job_json(v_job)
    || jsonb_build_object('created', v_created, 'reused_completed', false);
end;
$$;

comment on function public.create_speicherwert_job(uuid, uuid, jsonb) is
  'Server-only. Verifies the source (provenance, policy v1, PV pin). Returns a completed job with the same inputs and model versions from any build (reused_completed), otherwise creates or returns the job of the current simulation build.';

-- ---------------------------------------------------------------------------
-- Lease fence: writes need the current token and an unexpired lease.
-- ---------------------------------------------------------------------------

create or replace function private.speicherwert_require_live_lease(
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
  perform private.speicherwert_require_lease(p_job, p_block_token, p_operating_year);
  if p_job.block_lease_expires_at <= clock_timestamp() then
    raise exception 'PVN_SPEICHERWERT_LEASE_EXPIRED' using errcode = '22023';
  end if;
end;
$$;

revoke all on function private.speicherwert_require_live_lease(private.speicherwert_jobs, uuid, integer)
  from public, anon, authenticated, service_role;

create or replace function public.store_speicherwert_ledger_header(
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
  perform private.speicherwert_require_live_lease(v_job, p_block_token, null);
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

create or replace function public.store_speicherwert_ledger_year(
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
  perform private.speicherwert_require_live_lease(v_job, p_block_token, p_operating_year);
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

comment on function public.store_speicherwert_ledger_header(uuid, uuid, text, uuid, text, text, text, text, integer) is
  'Server-only. Stores the ledger header once (pinned build, current and unexpired block lease). Same content again: no-op. Different content: PVN_SPEICHERWERT_CONFLICT.';
comment on function public.store_speicherwert_ledger_year(uuid, uuid, text, uuid, integer, text, text, text, text, integer, text, text) is
  'Server-only. Stores one operating year (pinned build, current and unexpired block lease covering the year, pinned PV and header). Same content again: no-op. Different content: PVN_SPEICHERWERT_CONFLICT.';
comment on function public.renew_speicherwert_block(uuid, uuid, uuid, integer) is
  'Server-only. Extends the lease held by p_block_token, also after expiry as long as no other request has taken over. Lost lease (taken over, released or job complete): PVN_SPEICHERWERT_LEASE_LOST / PVN_SPEICHERWERT_JOB_COMPLETE.';

-- ---------------------------------------------------------------------------
-- Readiness probe
-- ---------------------------------------------------------------------------

create or replace function public.speicherwert_server_readiness()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'PVN_SPEICHERWERT_SERVER_ONLY' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'schema', 'speicherwert-server/2',
    'migrations', jsonb_build_array(
      '20261213120000', '20261214120000', '20261215120000', '20261215130000')
  );
end;
$$;

comment on function public.speicherwert_server_readiness() is
  'Server-only. Proves that the Speicherwert server schema (speicherwert-server/2) is applied and that the caller uses the service role.';

revoke all on function public.speicherwert_server_readiness()
  from public, anon, authenticated, service_role;
grant execute on function public.speicherwert_server_readiness() to service_role;
