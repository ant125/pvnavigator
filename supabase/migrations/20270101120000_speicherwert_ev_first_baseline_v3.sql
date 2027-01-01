-- SPEICHERWERT: zero-storage baseline v3 for EV-first sources.
--
-- EV-first PV-surplus (input.ev pv-surplus without phaseMode): the case
-- without storage is now planned without the battery system's standby demand
-- (zero-storage-baseline/v3, pv-core ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY).
-- v2 used the EV plan of the battery runs, which reserves 15 W although no
-- battery exists. Battery rows and BATTERY_MODEL_VERSION 1.3.1 are unchanged.
--
-- Changes:
--   * private.speicherwert_jobs: both baseline constraints also accept v3; a
--     job's baseline must equal the one of its EV-first source.
--   * private.speicherwert_assess_source: EV-first needs v3. v2 joins the
--     unmarked rows: PVN_SPEICHERWERT_SOURCE_LEGACY_BASELINE (recalculation
--     required). Unknown markers and markers on other modes stay INVALID. A
--     v3 source without a finite load above 0 kWh for the case without storage
--     (result_snapshot.speicherGrenz.averageLoadWithoutStorageKwhAnnual) is
--     INVALID as well. check_speicherwert_eligibility (Hub) uses this function.
--   * public.create_speicherwert_job: EV-first jobs carry v3; all other jobs
--     keep the recorded value v2.
--   * public.store_speicherwert_pricing: no new pricing for a completed
--     EV-first job of an older baseline rule
--     (PVN_SPEICHERWERT_SOURCE_LEGACY_BASELINE). Stored pricings stay readable
--     and storing an identical one again remains a no-op.
--   * public.speicherwert_server_readiness: lists this migration. The marker
--     stays speicherwert-server/3 on purpose: only EV-first sources are
--     affected, and a new marker would stop every evaluation between the
--     migration and the application release.
-- Everything else in the four functions is the unchanged definition from
-- 20261226120000 (assess, readiness), 20261215130000 (create) and
-- 20261213120000 (pricing).
--
-- Existing data: no row is rewritten or deleted. Completed EV-first jobs and
-- their ledgers keep v2 and stay readable. Jobs of all other charging modes
-- keep their input digest, so completed evaluations are still reused.
--
-- Order: apply this migration BEFORE the applications that write or expect
-- v3. The previous SPEICHERWERT build then gets "recalculation required" for
-- EV-first v2 sources and works unchanged for everything else. If the
-- application comes first, EV-first v3 sources are refused (fail closed).
--
-- Rollback (prepared, never executed):
-- supabase/rollback/20270101120000_speicherwert_ev_first_baseline_v3.rollback.sql
--
-- Not applied to any shared or production database by this change.

alter table private.speicherwert_jobs
  drop constraint speicherwert_jobs_source_baseline,
  drop constraint speicherwert_jobs_baseline_version,
  add constraint speicherwert_jobs_source_baseline
    check (
      (source_ev_first
        and source_zero_storage_baseline_version is not null
        and source_zero_storage_baseline_version in
          ('zero-storage-baseline/v2', 'zero-storage-baseline/v3'))
      or (not source_ev_first and source_zero_storage_baseline_version is null)
    ),
  add constraint speicherwert_jobs_baseline_version
    check (zero_storage_baseline_version
           = coalesce(source_zero_storage_baseline_version, 'zero-storage-baseline/v2'));

create or replace function private.speicherwert_assess_source(
  p_input jsonb,
  p_snapshot jsonb,
  p_result_schema_version text,
  p_battery_model_version text
)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_ev jsonb;
  v_meta jsonb;
  v_ev_first boolean;
  v_marker text := null;
  v_load jsonb;
begin
  if p_result_schema_version is null or p_battery_model_version is null then
    raise exception 'PVN_SPEICHERWERT_SOURCE_INVALID' using errcode = '22023';
  end if;
  if p_result_schema_version <> 'speicher-grenze-result/v3' then
    raise exception 'PVN_SPEICHERWERT_SOURCE_SCHEMA' using errcode = '22023';
  end if;
  if p_battery_model_version <> '1.3.1' then
    raise exception 'PVN_SPEICHERWERT_SOURCE_BATTERY_MODEL' using errcode = '22023';
  end if;
  if jsonb_typeof(p_input) is distinct from 'object'
     or jsonb_typeof(p_snapshot) is distinct from 'object' then
    raise exception 'PVN_SPEICHERWERT_SOURCE_INVALID' using errcode = '22023';
  end if;

  if p_snapshot ? 'zero_storage_baseline_version' then
    -- Known rules only; v2 is the former EV-first rule (see below).
    if not coalesce(p_snapshot -> 'zero_storage_baseline_version' in (
         '"zero-storage-baseline/v2"'::jsonb, '"zero-storage-baseline/v3"'::jsonb), false) then
      raise exception 'PVN_SPEICHERWERT_SOURCE_INVALID' using errcode = '22023';
    end if;
    v_marker := p_snapshot ->> 'zero_storage_baseline_version';
  end if;

  v_ev := p_input -> 'ev';
  v_ev_first := coalesce(
    jsonb_typeof(v_ev) = 'object'
      and v_ev -> 'enabled' = 'true'::jsonb
      and v_ev -> 'chargingStrategy' = '"pv-surplus"'::jsonb
      and coalesce(v_ev -> 'phaseMode', 'null'::jsonb) = 'null'::jsonb,
    false
  );

  if not v_ev_first then
    if v_marker is not null then
      raise exception 'PVN_SPEICHERWERT_SOURCE_INVALID' using errcode = '22023';
    end if;
    return jsonb_build_object('ev_first', false, 'zero_storage_baseline_version', null);
  end if;

  v_meta := p_snapshot -> 'ev';
  if not coalesce(
       jsonb_typeof(v_meta) = 'object'
         and v_meta -> 'enabled' = 'true'::jsonb
         and coalesce(v_meta -> 'phaseMode', 'null'::jsonb) = 'null'::jsonb,
       false
     ) then
    raise exception 'PVN_SPEICHERWERT_SOURCE_INVALID' using errcode = '22023';
  end if;
  if v_marker is distinct from 'zero-storage-baseline/v3' then
    raise exception 'PVN_SPEICHERWERT_SOURCE_LEGACY_BASELINE' using errcode = '22023';
  end if;
  -- v3 belongs to its own load: a number above zero within the double range
  -- (same rule as requireZeroStorageBaselineLoadKwh in TypeScript).
  v_load := p_snapshot -> 'speicherGrenz' -> 'averageLoadWithoutStorageKwhAnnual';
  if jsonb_typeof(v_load) is distinct from 'number' then
    raise exception 'PVN_SPEICHERWERT_SOURCE_INVALID' using errcode = '22023';
  end if;
  if (v_load #>> '{}')::numeric <= 0
     or (v_load #>> '{}')::numeric > 1.7976931348623157e308 then
    raise exception 'PVN_SPEICHERWERT_SOURCE_INVALID' using errcode = '22023';
  end if;
  return jsonb_build_object('ev_first', true, 'zero_storage_baseline_version', v_marker);
end;
$$;

revoke all on function private.speicherwert_assess_source(jsonb, jsonb, text, text)
  from public, anon, authenticated, service_role;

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
  v_baseline text;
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
  -- EV-first: the rule of the source. Every other charging mode keeps the
  -- value its jobs have always recorded (unchanged input digest and reuse).
  v_baseline := coalesce(v_assess ->> 'zero_storage_baseline_version', 'zero-storage-baseline/v2');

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
     or v_sim -> 'zeroStorageBaselineVersion' is distinct from to_jsonb(v_baseline)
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
    v_calc.battery_model_version, v_baseline,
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

revoke all on function public.create_speicherwert_job(uuid, uuid, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.create_speicherwert_job(uuid, uuid, jsonb) to service_role;

create or replace function public.store_speicherwert_pricing(
  p_user_id uuid,
  p_job_id uuid,
  p_economics_version text,
  p_assumptions jsonb,
  p_ledger_sha256 text,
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
  v_assumptions_sha text;
  v_existing private.speicherwert_pricings;
  v_id uuid;
begin
  v_job := private.speicherwert_server_job(p_user_id, p_job_id);
  if v_job.status <> 'complete' then
    raise exception 'PVN_SPEICHERWERT_NOT_COMPLETE' using errcode = '22023';
  end if;
  if lower(coalesce(p_ledger_sha256, '')) is distinct from v_job.ledger_sha256 then
    raise exception 'PVN_SPEICHERWERT_LEDGER_MISMATCH' using errcode = '22023';
  end if;
  if p_economics_version is distinct from 'speicherwert-economics/v1' then
    raise exception 'PVN_SPEICHERWERT_FORMAT' using errcode = '22023';
  end if;
  if jsonb_typeof(p_assumptions) is distinct from 'object'
     or octet_length(p_assumptions::text) > 65536 then
    raise exception 'PVN_SPEICHERWERT_ASSUMPTIONS' using errcode = '22023';
  end if;
  if p_format_version is distinct from 'speicherwert-pricing-result/v1' then
    raise exception 'PVN_SPEICHERWERT_FORMAT' using errcode = '22023';
  end if;
  if p_uncompressed_bytes is null
     or p_uncompressed_bytes < 1 or p_uncompressed_bytes > 4194304 then
    raise exception 'PVN_SPEICHERWERT_HEADER' using errcode = '22023';
  end if;
  v_content := private.speicherwert_check_content_sha(p_content_sha256);
  v_payload := private.speicherwert_decode_payload(p_payload_base64, p_sha256, 1000000);
  v_assumptions_sha := encode(extensions.digest(p_assumptions::text, 'sha256'), 'hex');

  select * into v_existing
    from private.speicherwert_pricings as pricing
   where pricing.job_id = v_job.id
     and pricing.economics_version = p_economics_version
     and pricing.assumptions_sha256 = v_assumptions_sha;
  if found then
    if v_existing.content_sha256 = v_content then
      return jsonb_build_object('pricing_id', v_existing.id, 'job_id', v_job.id,
                                'assumptions_sha256', v_assumptions_sha,
                                'status', 'unchanged');
    end if;
    raise exception 'PVN_SPEICHERWERT_CONFLICT' using errcode = '22023';
  end if;

  -- Completed EV-first jobs of an older baseline rule stay readable with the
  -- pricings they have; a new pricing would combine new prices with
  -- superseded energy flows. Recalculate in SPEICHERGRENZE first.
  if v_job.source_ev_first
     and v_job.source_zero_storage_baseline_version is distinct from 'zero-storage-baseline/v3' then
    raise exception 'PVN_SPEICHERWERT_SOURCE_LEGACY_BASELINE' using errcode = '22023';
  end if;

  insert into private.speicherwert_pricings (
    job_id, economics_version, assumptions, assumptions_sha256, ledger_sha256,
    format_version, payload, sha256, content_sha256, uncompressed_bytes,
    compressed_bytes
  ) values (
    v_job.id, p_economics_version, p_assumptions, v_assumptions_sha,
    v_job.ledger_sha256, p_format_version, v_payload, lower(p_sha256), v_content,
    p_uncompressed_bytes, octet_length(v_payload)
  )
  returning id into v_id;

  return jsonb_build_object('pricing_id', v_id, 'job_id', v_job.id,
                            'assumptions_sha256', v_assumptions_sha,
                            'status', 'stored');
end;
$$;

revoke all on function public.store_speicherwert_pricing(uuid, uuid, text, jsonb, text, text, text, text, text, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.store_speicherwert_pricing(uuid, uuid, text, jsonb, text, text, text, text, text, integer)
  to service_role;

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
    'schema', 'speicherwert-server/3',
    'sourceBatteryModelVersion', '1.3.1',
    'migrations', jsonb_build_array(
      '20261213120000', '20261214120000', '20261215120000', '20261215130000',
      '20261226120000', '20270101120000')
  );
end;
$$;

revoke all on function public.speicherwert_server_readiness()
  from public, anon, authenticated, service_role;
grant execute on function public.speicherwert_server_readiness() to service_role;
