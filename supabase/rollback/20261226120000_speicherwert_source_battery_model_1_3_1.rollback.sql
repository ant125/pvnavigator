-- ROLLBACK of 20261226120000_speicherwert_source_battery_model_1_3_1.sql.
--
-- NOT A MIGRATION. Kept outside supabase/migrations/ so that neither
-- `supabase db push` nor `supabase db reset` (config.toml: migrations dir,
-- seed sql_paths ./post-deploy/*.sql and ./seed.sql) can pick it up.
-- Prepared 2026-12-28; never executed (not locally, not in production).
--
-- Use only after an owner decision to roll back battery model 1.3.1 (the
-- migration was corrected from 1.3.0 to 1.3.1 and renamed from
-- ..._1_3_0.sql before release, 2026-12-27):
--   1. Copy this file to supabase/migrations/<new timestamp after
--      20261226120000>_speicherwert_source_battery_model_1_2_0_rollback.sql
--      (a forward migration; never edit or delete the applied 20261226120000
--      or its history row).
--   2. Roll back the applications FIRST: SPEICHERWERT to the build that expects
--      readiness marker speicherwert-server/2 and BATTERY_MODEL_VERSION 1.2.0
--      (it reports not ready until step 3, i.e. fails closed); SPEICHERGRENZE
--      to the 1.2.0 build.
--   3. Dry run, then `supabase db push --linked`.
--
-- Effect (one transaction):
--   * private.speicherwert_assess_source: literal '1.3.1' -> '1.2.0'. Body is
--     the unchanged definition from 20261213120000_speicherwert_jobs.sql,
--     copied verbatim below.
--   * public.speicherwert_server_readiness(): marker speicherwert-server/3 ->
--     speicherwert-server/2, field sourceBatteryModelVersion removed. Body is
--     the unchanged definition from
--     20261215130000_speicherwert_completed_reuse_and_lease_fence.sql,
--     copied verbatim below.
--   * No table, row, policy or other grant changes. No data is deleted or
--     rewritten: calculations, jobs, ledgers and pricing rows created under
--     1.3.1 stay stored and readable; their battery_model_version stays
--     '1.3.1'. They cannot be used as sources for new SPEICHERWERT jobs
--     under the 1.2.0 policy (the source check returns 'battery-model-version').
--   * Unfinished 1.3.1 jobs are pinned to the 1.3.1 build: the 1.2.0 build
--     answers restart-required before any write; a restart runs the source
--     check, which refuses a 1.3.1 source.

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
  if p_battery_model_version <> '1.2.0' then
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
-- Readiness probe (marker speicherwert-server/2)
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
