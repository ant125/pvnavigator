-- Batched source check for the SPEICHERWERT start page
-- (docs/internal/speicherwert-model.md §8e).
--
-- One read-only call answers, for up to 50 calculations of one owner, what
-- check_calculation_provenance answers for one, plus whether a PV profile is
-- stored. Without it the list needs one or two requests per calculation.
--
-- Rows are read one after another in id order under a share lock, so a
-- robustness update that replaces snapshot and record in one transaction is
-- seen either completely or not at all. Ids that do not exist or belong to
-- another account are left out; the caller cannot tell the two apart.
--
-- Adds one function. No table, row, grant or policy is changed.
-- search_path is empty. Default EXECUTE grants are revoked after CREATE.

create or replace function public.check_speicherwert_sources(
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
  v_id uuid;
  v_result jsonb := '[]'::jsonb;
begin
  perform private.calculation_provenance_require_server(p_user_id);
  if p_calculation_ids is null or cardinality(p_calculation_ids) > 50 then
    raise exception 'PVN_SPEICHERWERT_SOURCE_BATCH' using errcode = '22023';
  end if;
  for v_id in
    select calculation.id
      from public.calculations as calculation
     where calculation.id = any (p_calculation_ids)
       and calculation.user_id = p_user_id
     order by calculation.id
       for share
  loop
    v_result := v_result || jsonb_build_array(
      jsonb_build_object('calculation_id', v_id)
      || private.calculation_provenance_assess(v_id)
      || jsonb_build_object('pv_weather_stored', exists (
           select 1
             from private.calculation_pv_weather as weather
            where weather.calculation_id = v_id
         ))
    );
  end loop;
  return v_result;
end;
$$;

comment on function public.check_speicherwert_sources(uuid, uuid[]) is
  'Server-only, read-only. Provenance status (valid, missing, mismatch) and PV presence of up to 50 calculations owned by p_user_id. Unknown and foreign ids are omitted.';

revoke all on function public.check_speicherwert_sources(uuid, uuid[])
  from public, anon, authenticated, service_role;
grant execute on function public.check_speicherwert_sources(uuid, uuid[])
  to service_role;
