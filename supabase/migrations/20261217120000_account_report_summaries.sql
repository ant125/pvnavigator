-- Report summaries for the Hub account pages (/konto, /konto/berechnungen;
-- docs/internal/speicherwert-model.md §8f).
--
-- The Hub lists SPEICHERGRENZE calculations through RLS. To show, next to
-- each calculation, whether a SPEICHERWERT evaluation is saved and whether a
-- new one can be started, it needs two reads it cannot do itself: the
-- Speicherwert tables live in schema private, and the source check depends on
-- the reuse policy and the provenance record, which the Hub must not import
-- (physics code).
--
--   * list_speicherwert_evaluations(): owner-scoped (auth.uid()), granted to
--     authenticated. One row per source calculation with at least one pricing
--     of a completed job: newest pricing (id, job, time, tariff in ct/kWh)
--     and the number of pricings. Links to the saved evaluation need exactly
--     these three ids (source, job, pricing); SPEICHERWERT checks again that
--     they belong together and to the signed-in user.
--   * check_speicherwert_eligibility(p_user_id, ids): server-only
--     (service_role, user id verified by the calling server). Same verdict
--     and the same order of checks as assessSourceCalculations in
--     packages/speicherwert-store/src/jobFlow.ts: reuse policy v1 (SQL twin
--     private.speicherwert_assess_source), provenance record, unreadable
--     metadata, stored PV. At most 50 ids, like check_speicherwert_sources.
--
-- Both functions only read. Adds two functions; no table, row, grant of an
-- existing object or policy is changed. search_path is empty. Default
-- EXECUTE grants are revoked after CREATE.

-- ---------------------------------------------------------------------------
-- Saved evaluations per source calculation (owner-scoped)
-- ---------------------------------------------------------------------------

create or replace function public.list_speicherwert_evaluations()
returns table (
  source_calculation_id uuid,
  job_id uuid,
  pricing_id uuid,
  priced_at timestamptz,
  evaluation_count integer,
  import_ct_per_kwh numeric,
  feed_in_ct_per_kwh numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'PVN_SPEICHERWERT_UNAUTHENTICATED' using errcode = '42501';
  end if;
  return query
  with owned as (
    select job.source_calculation_id as source_id,
           job.id as owned_job_id,
           pricing.id as owned_pricing_id,
           pricing.created_at as created,
           pricing.assumptions as assumptions
      from private.speicherwert_pricings as pricing
      join private.speicherwert_jobs as job on job.id = pricing.job_id
     where job.user_id = v_user
       and job.status = 'complete'
  ),
  ranked as (
    select owned.*,
           row_number() over (
             partition by owned.source_id
             order by owned.created desc, owned.owned_pricing_id desc
           ) as position,
           count(*) over (partition by owned.source_id) as total
      from owned
  )
  select ranked.source_id,
         ranked.owned_job_id,
         ranked.owned_pricing_id,
         ranked.created,
         ranked.total::integer,
         -- Display values in ct/kWh (exact numeric); null when the stored
         -- assumption is not a single number.
         case
           when jsonb_typeof(ranked.assumptions #> '{importTariff,grossVariablePriceEurPerKwh}') = 'number'
             then (ranked.assumptions #>> '{importTariff,grossVariablePriceEurPerKwh}')::numeric * 100
         end,
         case
           when jsonb_typeof(ranked.assumptions #> '{feedInTariff,segments}') = 'array'
                and jsonb_array_length(ranked.assumptions #> '{feedInTariff,segments}') = 1
                and jsonb_typeof(ranked.assumptions #> '{feedInTariff,segments,0,eurPerKwh}') = 'number'
             then (ranked.assumptions #>> '{feedInTariff,segments,0,eurPerKwh}')::numeric * 100
         end
    from ranked
   where ranked.position = 1
   order by ranked.created desc, ranked.owned_pricing_id desc;
end;
$$;

comment on function public.list_speicherwert_evaluations() is
  'Owner-scoped (auth.uid()), read-only. Per source calculation with a priced, completed Speicherwert job: newest pricing (source, job and pricing id, time, tariff in ct/kWh) and the number of pricings.';

revoke all on function public.list_speicherwert_evaluations()
  from public, anon, authenticated, service_role;
grant execute on function public.list_speicherwert_evaluations() to authenticated;

-- ---------------------------------------------------------------------------
-- Source check for the account list (server-only)
-- ---------------------------------------------------------------------------

create or replace function public.check_speicherwert_eligibility(
  p_user_id uuid,
  p_calculation_ids uuid[]
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_calc record;
  v_reason text;
  v_unreadable boolean;
  v_provenance text;
  v_status text;
  v_result jsonb := '[]'::jsonb;
begin
  perform private.calculation_provenance_require_server(p_user_id);
  if p_calculation_ids is null or cardinality(p_calculation_ids) > 50 then
    raise exception 'PVN_SPEICHERWERT_SOURCE_BATCH' using errcode = '22023';
  end if;

  -- Read one after another in id order under a share lock, as
  -- check_speicherwert_sources does: a robustness update that replaces
  -- snapshot and record in one transaction is seen completely or not at all.
  for v_calc in
    select calculation.id, calculation.input, calculation.result_snapshot,
           calculation.result_schema_version, calculation.battery_model_version
      from public.calculations as calculation
     where calculation.id = any (p_calculation_ids)
       and calculation.user_id = p_user_id
       and calculation.product_key = 'speicher_grenze'
     order by calculation.id
       for share
  loop
    v_reason := null;
    v_unreadable := false;

    -- 1. Reuse policy v1 (versions, then the EV-first baseline marker).
    begin
      perform private.speicherwert_assess_source(
        v_calc.input, v_calc.result_snapshot,
        v_calc.result_schema_version, v_calc.battery_model_version);
    exception when sqlstate '22023' then
      case sqlerrm
        when 'PVN_SPEICHERWERT_SOURCE_SCHEMA' then v_reason := 'result-schema-version';
        when 'PVN_SPEICHERWERT_SOURCE_BATTERY_MODEL' then v_reason := 'battery-model-version';
        when 'PVN_SPEICHERWERT_SOURCE_LEGACY_BASELINE' then v_reason := 'legacy-ev-first-baseline';
        when 'PVN_SPEICHERWERT_SOURCE_INVALID' then v_unreadable := true;
        else raise;
      end case;
    end;

    -- 2. Provenance record (also for unreadable rows: a missing record means
    --    a new calculation, whatever the row contains).
    if v_reason is null then
      v_provenance := private.calculation_provenance_assess(v_calc.id) ->> 'status';
      if v_provenance = 'missing' then
        v_reason := 'source-provenance-missing';
      elsif v_provenance = 'mismatch' then
        v_reason := 'source-provenance-mismatch';
      elsif v_provenance is distinct from 'valid' then
        raise exception 'PVN_SPEICHERWERT_PROVENANCE' using errcode = '22023';
      end if;
    end if;

    -- 3. Unreadable metadata with a valid record; 4. stored PV profile.
    if v_reason is not null then
      v_status := 'recalculation-required';
    elsif v_unreadable then
      v_status := 'invalid';
    elsif not exists (
      select 1
        from private.calculation_pv_weather as weather
       where weather.calculation_id = v_calc.id
    ) then
      v_status := 'recalculation-required';
      v_reason := 'source-pv-missing';
    else
      v_status := 'usable';
    end if;

    v_result := v_result || jsonb_build_array(jsonb_build_object(
      'calculation_id', v_calc.id,
      'status', v_status,
      'reason', v_reason
    ));
  end loop;
  return v_result;
end;
$$;

comment on function public.check_speicherwert_eligibility(uuid, uuid[]) is
  'Server-only, read-only. Speicherwert source verdict (usable, recalculation-required with reason, invalid) of up to 50 SPEICHERGRENZE calculations owned by p_user_id, in the order of assessSourceCalculations. Unknown, foreign and other-product ids are omitted.';

revoke all on function public.check_speicherwert_eligibility(uuid, uuid[])
  from public, anon, authenticated, service_role;
grant execute on function public.check_speicherwert_eligibility(uuid, uuid[])
  to service_role;
