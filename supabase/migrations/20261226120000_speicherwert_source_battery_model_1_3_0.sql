-- SPEICHERWERT source compatibility: battery model 1.3.0.
--
-- pv-core BATTERY_MODEL_VERSION moves from 1.2.0 to 1.3.0 (automatic
-- maintenance of the protected backup reserve). Policy
-- speicherwert-source-reuse/v1 stays strict: a SpeicherGrenze source is
-- eligible only when its battery_model_version equals the current model.
-- Mirrors SOURCE_REUSE_POLICY_V1.batteryModelVersion in
-- packages/energy-simulation (which reads BATTERY_MODEL_VERSION).
--
-- Only the version literal changes; every other check and its order are the
-- unchanged definition from 20261213120000_speicherwert_jobs.sql.
--
-- Effects:
--   * Sources stored with 1.2.0 (all reports made before this model) get
--     'battery-model-version' from the source check and from
--     private.speicherwert_assess_source. They are not recalculated; the
--     owner recalculates them in SPEICHERGRENZE to use them in SPEICHERWERT.
--   * Jobs and ledgers already stored keep their pinned 1.2.0 model (stored
--     rows are not rewritten) and stay readable.
--
-- Readiness marker: the same migration moves speicherwert_server_readiness()
-- from 'speicherwert-server/2' to 'speicherwert-server/3' and reports the
-- battery model the source policy accepts ('sourceBatteryModelVersion').
-- checkSpeicherwertReadiness (@speicherwert/store) requires both, so an
-- application with model 1.3.0 reports "database-schema-outdated" while this
-- migration is missing, and a pre-1.3.0 application reports it once the
-- migration is applied. Source policy and marker change in one transaction.
--
-- Rollback: re-create private.speicherwert_assess_source from 20261213120000
-- (literal '1.2.0') and public.speicherwert_server_readiness from
-- 20261215130000 (marker 'speicherwert-server/2') together with the
-- application rollback to BATTERY_MODEL_VERSION 1.2.0. Prepared, reviewed and
-- never executed: supabase/rollback/20261226120000_speicherwert_source_battery_model_1_3_0.rollback.sql
-- (outside the migrations directory; procedure and limits in docs/deploy.md).
-- Deploy order (docs/deploy.md): SPEICHERGRENZE 1.3.0, then SPEICHERWERT 1.3.0
-- (not ready, fail-closed, until this migration), then this migration. Without
-- it the database refuses every 1.3.0 source and readiness stays false.
--
-- Not applied to any shared or production database by this change.

-- Source compatibility, policy speicherwert-source-reuse/v1. Mirrors
-- assessSourceReuseV1 (order of checks included). Returns the EV-first flag
-- and the baseline marker; raises otherwise.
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
begin
  if p_result_schema_version is null or p_battery_model_version is null then
    raise exception 'PVN_SPEICHERWERT_SOURCE_INVALID' using errcode = '22023';
  end if;
  if p_result_schema_version <> 'speicher-grenze-result/v3' then
    raise exception 'PVN_SPEICHERWERT_SOURCE_SCHEMA' using errcode = '22023';
  end if;
  if p_battery_model_version <> '1.3.0' then
    raise exception 'PVN_SPEICHERWERT_SOURCE_BATTERY_MODEL' using errcode = '22023';
  end if;
  if jsonb_typeof(p_input) is distinct from 'object'
     or jsonb_typeof(p_snapshot) is distinct from 'object' then
    raise exception 'PVN_SPEICHERWERT_SOURCE_INVALID' using errcode = '22023';
  end if;

  if p_snapshot ? 'zero_storage_baseline_version' then
    if p_snapshot -> 'zero_storage_baseline_version'
       is distinct from '"zero-storage-baseline/v2"'::jsonb then
      raise exception 'PVN_SPEICHERWERT_SOURCE_INVALID' using errcode = '22023';
    end if;
    v_marker := 'zero-storage-baseline/v2';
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
  if v_marker is null then
    raise exception 'PVN_SPEICHERWERT_SOURCE_LEGACY_BASELINE' using errcode = '22023';
  end if;
  return jsonb_build_object('ev_first', true, 'zero_storage_baseline_version', v_marker);
end;
$$;

revoke all on function private.speicherwert_assess_source(jsonb, jsonb, text, text)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Readiness probe (marker speicherwert-server/3)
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
    'schema', 'speicherwert-server/3',
    'sourceBatteryModelVersion', '1.3.0',
    'migrations', jsonb_build_array(
      '20261213120000', '20261214120000', '20261215120000', '20261215130000',
      '20261226120000')
  );
end;
$$;

comment on function public.speicherwert_server_readiness() is
  'Server-only. Proves that the Speicherwert server schema (speicherwert-server/3, incl. the battery model 1.3.0 source policy) is applied and that the caller uses the service role.';

revoke all on function public.speicherwert_server_readiness()
  from public, anon, authenticated, service_role;
grant execute on function public.speicherwert_server_readiness() to service_role;
