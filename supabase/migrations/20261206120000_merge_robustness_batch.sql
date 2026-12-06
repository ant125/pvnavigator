-- Atomic merge of one Robustheitsanalyse window into calculations.result_snapshot.
--
-- Physics stay in Node. These functions only merge already-computed KPI rows,
-- apply a Node-built cohort payload, and clear continuation when both cohorts
-- are finished. The row lock is held only for the merge/finalize statements,
-- never during the multi-minute simulation.
--
-- Existing tables, policies and other functions stay as they are.
-- search_path is empty. Ownership is auth.uid() = calculations.user_id.
-- Default EXECUTE grants to PUBLIC are revoked immediately after CREATE.

-- ---------------------------------------------------------------------------
-- Helpers (private): merge JSON arrays by object key, then order by key list.
-- ---------------------------------------------------------------------------

create or replace function private.merge_jsonb_object_rows_by_key(
  p_existing jsonb,
  p_incoming jsonb,
  p_key text
)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_order text[] := '{}';
  v_map jsonb := '{}'::jsonb;
  v_row jsonb;
  v_key text;
  v_keys text[];
  v_out jsonb := '[]'::jsonb;
  i integer;
begin
  if p_existing is null or jsonb_typeof(p_existing) <> 'array' then
    p_existing := '[]'::jsonb;
  end if;
  if p_incoming is null or jsonb_typeof(p_incoming) <> 'array' then
    p_incoming := '[]'::jsonb;
  end if;

  for v_row in select value from jsonb_array_elements(p_existing)
  loop
    v_key := v_row ->> p_key;
    if v_key is null or v_key = '' then
      raise exception 'PVN_ROBUSTNESS_ROW_KEY' using errcode = '22023';
    end if;
    if not (v_map ? v_key) then
      v_order := array_append(v_order, v_key);
    end if;
    v_map := v_map || jsonb_build_object(v_key, v_row);
  end loop;

  for v_row in select value from jsonb_array_elements(p_incoming)
  loop
    v_key := v_row ->> p_key;
    if v_key is null or v_key = '' then
      raise exception 'PVN_ROBUSTNESS_ROW_KEY' using errcode = '22023';
    end if;
    if not (v_map ? v_key) then
      v_order := array_append(v_order, v_key);
    end if;
    v_map := v_map || jsonb_build_object(v_key, v_row);
  end loop;

  for i in 1 .. coalesce(array_length(v_order, 1), 0)
  loop
    v_out := v_out || jsonb_build_array(v_map -> v_order[i]);
  end loop;
  return v_out;
end;
$$;

revoke all on function private.merge_jsonb_object_rows_by_key(jsonb, jsonb, text)
  from public, anon, authenticated, service_role;

create or replace function private.order_jsonb_object_rows_by_keys(
  p_rows jsonb,
  p_key text,
  p_key_order jsonb
)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_map jsonb := '{}'::jsonb;
  v_row jsonb;
  v_key text;
  v_out jsonb := '[]'::jsonb;
  v_expected text;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    p_rows := '[]'::jsonb;
  end if;
  if p_key_order is null or jsonb_typeof(p_key_order) <> 'array' then
    raise exception 'PVN_ROBUSTNESS_KEY_ORDER' using errcode = '22023';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows)
  loop
    v_key := v_row ->> p_key;
    if v_key is null or v_key = '' then
      raise exception 'PVN_ROBUSTNESS_ROW_KEY' using errcode = '22023';
    end if;
    v_map := v_map || jsonb_build_object(v_key, v_row);
  end loop;

  for v_expected in
    select value #>> '{}' from jsonb_array_elements(p_key_order)
  loop
    if v_map ? v_expected then
      v_out := v_out || jsonb_build_array(v_map -> v_expected);
    end if;
  end loop;
  return v_out;
end;
$$;

revoke all on function private.order_jsonb_object_rows_by_keys(jsonb, text, jsonb)
  from public, anon, authenticated, service_role;

create or replace function private.robustness_continuation_matches(
  p_stored jsonb,
  p_expected jsonb
)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_stored is null or p_expected is null then
    return false;
  end if;
  if jsonb_typeof(p_stored) <> 'object' or jsonb_typeof(p_expected) <> 'object' then
    return false;
  end if;
  return
    (p_stored ->> 'batchSize') is not distinct from (p_expected ->> 'batchSize')
    and (p_stored ->> 'householdCount') is not distinct from (p_expected ->> 'householdCount')
    and (p_stored ->> 'wasserWasserCount') is not distinct from (p_expected ->> 'wasserWasserCount')
    and (p_stored ->> 'bdewTechnicalSizeKwh') is not distinct from (p_expected ->> 'bdewTechnicalSizeKwh')
    and (p_stored ->> 'energyCapacityKwh') is not distinct from (p_expected ->> 'energyCapacityKwh')
    and (p_stored ->> 'productionTechnicalSizeKwh')
      is not distinct from (p_expected ->> 'productionTechnicalSizeKwh')
    and (
      (p_expected ->> 'pvWeatherSha256') is null
      or (p_stored ->> 'pvWeatherSha256') is not distinct from (p_expected ->> 'pvWeatherSha256')
    );
end;
$$;

revoke all on function private.robustness_continuation_matches(jsonb, jsonb)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Merge one window of KPI rows into result_snapshot.robustnessPartial.
-- ---------------------------------------------------------------------------

create or replace function public.merge_calculation_robustness_batch(
  p_calculation_id uuid,
  p_kind text,
  p_offset integer,
  p_incoming jsonb,
  p_expected_keys jsonb,
  p_cohort_key_order jsonb,
  p_expected_continuation jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_snapshot jsonb;
  v_continuation jsonb;
  v_partial jsonb;
  v_key_field text;
  v_partial_field text;
  v_rows jsonb;
  v_merged jsonb;
  v_ordered jsonb;
  v_incoming_keys text[];
  v_expected_keys text[];
  v_household_count integer;
  v_ww_count integer;
  v_completed integer;
  v_total integer;
  v_household_ready boolean;
  v_ww_ready boolean;
  v_has_robustness boolean;
  v_has_ww boolean;
begin
  if v_user is null then
    raise exception 'PVN_ROBUSTNESS_UNAUTHENTICATED' using errcode = '42501';
  end if;

  if p_kind is distinct from 'household' and p_kind is distinct from 'wasserwasser' then
    raise exception 'PVN_ROBUSTNESS_KIND' using errcode = '22023';
  end if;

  if p_incoming is null or jsonb_typeof(p_incoming) <> 'array' then
    raise exception 'PVN_ROBUSTNESS_INCOMING' using errcode = '22023';
  end if;
  if p_expected_keys is null or jsonb_typeof(p_expected_keys) <> 'array' then
    raise exception 'PVN_ROBUSTNESS_EXPECTED_KEYS' using errcode = '22023';
  end if;
  if p_cohort_key_order is null or jsonb_typeof(p_cohort_key_order) <> 'array' then
    raise exception 'PVN_ROBUSTNESS_KEY_ORDER' using errcode = '22023';
  end if;
  if p_expected_continuation is null or jsonb_typeof(p_expected_continuation) <> 'object' then
    raise exception 'PVN_ROBUSTNESS_CONTINUATION' using errcode = '22023';
  end if;

  select c.result_snapshot
    into v_snapshot
    from public.calculations as c
   where c.id = p_calculation_id
     and c.user_id = v_user
   for update;

  if not found then
    raise exception 'PVN_ROBUSTNESS_NOT_FOUND' using errcode = '42501';
  end if;

  if v_snapshot is null or jsonb_typeof(v_snapshot) <> 'object' then
    v_snapshot := '{}'::jsonb;
  end if;

  v_continuation := v_snapshot -> 'robustnessContinuation';
  v_has_robustness := jsonb_typeof(v_snapshot -> 'robustness') = 'object';
  v_has_ww := jsonb_typeof(v_snapshot -> 'wasserWasserRobustness') = 'object';

  -- Fully finished report: late retry must not reopen pending state.
  if v_continuation is null
     or jsonb_typeof(v_continuation) <> 'object' then
    if p_kind = 'household' and v_has_robustness then
      return jsonb_build_object(
        'status', 'already_complete',
        'kind', p_kind,
        'houses', coalesce(v_snapshot #>'{robustness,houses}', '[]'::jsonb),
        'ww_profiles', coalesce(v_snapshot #>'{wasserWasserRobustness,profiles}', '[]'::jsonb),
        'household_count', coalesce((v_snapshot #>> '{robustness,cohortSize}')::integer, 0),
        'wasser_wasser_count', coalesce((v_snapshot #>> '{wasserWasserRobustness,cohortSize}')::integer, 0),
        'household_ready', true,
        'ww_ready', v_has_ww or coalesce((p_expected_continuation ->> 'wasserWasserCount')::integer, 0) = 0,
        'has_robustness', v_has_robustness,
        'has_ww_robustness', v_has_ww,
        'robustness', v_snapshot -> 'robustness',
        'wasserWasserRobustness', v_snapshot -> 'wasserWasserRobustness',
        'continuation', null,
        'completed', coalesce(jsonb_array_length(v_snapshot #>'{robustness,houses}'), 0),
        'total', coalesce((v_snapshot #>> '{robustness,cohortSize}')::integer, 0)
      );
    end if;
    if p_kind = 'wasserwasser' and v_has_ww then
      return jsonb_build_object(
        'status', 'already_complete',
        'kind', p_kind,
        'houses', coalesce(v_snapshot #>'{robustness,houses}', '[]'::jsonb),
        'ww_profiles', coalesce(v_snapshot #>'{wasserWasserRobustness,profiles}', '[]'::jsonb),
        'household_count', coalesce((v_snapshot #>> '{robustness,cohortSize}')::integer, 0),
        'wasser_wasser_count', coalesce((v_snapshot #>> '{wasserWasserRobustness,cohortSize}')::integer, 0),
        'household_ready', v_has_robustness,
        'ww_ready', true,
        'has_robustness', v_has_robustness,
        'has_ww_robustness', true,
        'robustness', v_snapshot -> 'robustness',
        'wasserWasserRobustness', v_snapshot -> 'wasserWasserRobustness',
        'continuation', null,
        'completed', coalesce(jsonb_array_length(v_snapshot #>'{wasserWasserRobustness,profiles}'), 0),
        'total', coalesce((v_snapshot #>> '{wasserWasserRobustness,cohortSize}')::integer, 0)
      );
    end if;
    raise exception 'PVN_ROBUSTNESS_NOT_OPEN' using errcode = 'P0001';
  end if;

  if not private.robustness_continuation_matches(v_continuation, p_expected_continuation) then
    raise exception 'PVN_ROBUSTNESS_CONTINUATION_MISMATCH' using errcode = 'P0001';
  end if;

  v_household_count := (v_continuation ->> 'householdCount')::integer;
  v_ww_count := (v_continuation ->> 'wasserWasserCount')::integer;
  if v_household_count is null or v_household_count < 1 then
    raise exception 'PVN_ROBUSTNESS_CONTINUATION' using errcode = '22023';
  end if;
  if v_ww_count is null or v_ww_count < 0 then
    raise exception 'PVN_ROBUSTNESS_CONTINUATION' using errcode = '22023';
  end if;

  if p_offset is null
     or p_offset < 0
     or (p_offset % (v_continuation ->> 'batchSize')::integer) <> 0 then
    raise exception 'PVN_ROBUSTNESS_OFFSET' using errcode = '22023';
  end if;

  v_total := case when p_kind = 'household' then v_household_count else v_ww_count end;
  if p_kind = 'wasserwasser' and v_ww_count = 0 then
    raise exception 'PVN_ROBUSTNESS_NO_WW' using errcode = 'P0001';
  end if;
  if p_offset >= v_total then
    raise exception 'PVN_ROBUSTNESS_OFFSET' using errcode = '22023';
  end if;

  v_key_field := case when p_kind = 'household' then 'houseId' else 'profileId' end;
  v_partial_field := case when p_kind = 'household' then 'houses' else 'wwProfiles' end;

  select array_agg(value #>> '{}' order by ordinality)
    into v_expected_keys
    from jsonb_array_elements(p_expected_keys) with ordinality;
  select array_agg(elem ->> v_key_field order by ordinality)
    into v_incoming_keys
    from jsonb_array_elements(p_incoming) with ordinality as t(elem, ordinality);

  if v_incoming_keys is null then
    v_incoming_keys := '{}';
  end if;
  if v_expected_keys is null or coalesce(array_length(v_expected_keys, 1), 0) = 0 then
    raise exception 'PVN_ROBUSTNESS_EXPECTED_KEYS' using errcode = '22023';
  end if;

  -- Incoming keys must be exactly the expected window (set equality).
  if exists (
       select 1 from unnest(coalesce(v_incoming_keys, '{}'::text[])) as k
        where k is null or k = ''
     )
     or exists (
       select unnest(coalesce(v_incoming_keys, '{}'::text[]))
       except
       select unnest(coalesce(v_expected_keys, '{}'::text[]))
     )
     or exists (
       select unnest(coalesce(v_expected_keys, '{}'::text[]))
       except
       select unnest(coalesce(v_incoming_keys, '{}'::text[]))
     ) then
    raise exception 'PVN_ROBUSTNESS_WINDOW_KEYS' using errcode = '22023';
  end if;

  if (
    select count(*) from unnest(coalesce(v_incoming_keys, '{}'::text[]))
  ) <> (
    select count(distinct k) from unnest(coalesce(v_incoming_keys, '{}'::text[])) as k
  ) then
    raise exception 'PVN_ROBUSTNESS_DUPLICATE_KEY' using errcode = '22023';
  end if;
  v_partial := coalesce(v_snapshot -> 'robustnessPartial', '{}'::jsonb);
  if jsonb_typeof(v_partial) <> 'object' then
    v_partial := '{}'::jsonb;
  end if;
  v_rows := coalesce(v_partial -> v_partial_field, '[]'::jsonb);
  v_merged := private.merge_jsonb_object_rows_by_key(v_rows, p_incoming, v_key_field);

  if jsonb_array_length(v_merged) > v_total then
    raise exception 'PVN_ROBUSTNESS_OVERFLOW' using errcode = 'P0001';
  end if;

  v_ordered := private.order_jsonb_object_rows_by_keys(
    v_merged,
    v_key_field,
    p_cohort_key_order
  );
  v_partial := v_partial || jsonb_build_object(v_partial_field, v_ordered);
  v_snapshot := v_snapshot || jsonb_build_object('robustnessPartial', v_partial);

  update public.calculations
     set result_snapshot = v_snapshot
   where id = p_calculation_id
     and user_id = v_user;

  v_completed := jsonb_array_length(v_ordered);
  v_household_ready :=
    jsonb_array_length(coalesce(v_partial -> 'houses', '[]'::jsonb)) >= v_household_count;
  v_ww_ready :=
    v_ww_count = 0
    or jsonb_array_length(coalesce(v_partial -> 'wwProfiles', '[]'::jsonb)) >= v_ww_count;

  return jsonb_build_object(
    'status', 'merged',
    'kind', p_kind,
    'houses', coalesce(v_partial -> 'houses', '[]'::jsonb),
    'ww_profiles', coalesce(v_partial -> 'wwProfiles', '[]'::jsonb),
    'household_count', v_household_count,
    'wasser_wasser_count', v_ww_count,
    'household_ready', v_household_ready,
    'ww_ready', v_ww_ready,
    'has_robustness', jsonb_typeof(v_snapshot -> 'robustness') = 'object',
    'has_ww_robustness', jsonb_typeof(v_snapshot -> 'wasserWasserRobustness') = 'object',
    'continuation', v_continuation,
    'completed', v_completed,
    'total', v_total
  );
end;
$$;

comment on function public.merge_calculation_robustness_batch(
  uuid, text, integer, jsonb, jsonb, jsonb, jsonb
) is
  'Merges one robustness window into result_snapshot for the owning auth.uid(). Idempotent by houseId/profileId. Does not run physics.';

revoke all on function public.merge_calculation_robustness_batch(
  uuid, text, integer, jsonb, jsonb, jsonb, jsonb
) from public, anon, authenticated, service_role;
grant execute on function public.merge_calculation_robustness_batch(
  uuid, text, integer, jsonb, jsonb, jsonb, jsonb
) to authenticated;

-- ---------------------------------------------------------------------------
-- Apply Node-built cohort payload once the merged rows are complete.
-- ---------------------------------------------------------------------------

create or replace function public.finalize_calculation_robustness_cohort(
  p_calculation_id uuid,
  p_kind text,
  p_payload jsonb,
  p_expected_continuation jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_snapshot jsonb;
  v_continuation jsonb;
  v_partial jsonb;
  v_household_count integer;
  v_ww_count integer;
  v_houses jsonb;
  v_ww jsonb;
  v_household_done boolean;
  v_ww_done boolean;
begin
  if v_user is null then
    raise exception 'PVN_ROBUSTNESS_UNAUTHENTICATED' using errcode = '42501';
  end if;

  if p_kind is distinct from 'household' and p_kind is distinct from 'wasserwasser' then
    raise exception 'PVN_ROBUSTNESS_KIND' using errcode = '22023';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'PVN_ROBUSTNESS_PAYLOAD' using errcode = '22023';
  end if;
  if p_expected_continuation is null or jsonb_typeof(p_expected_continuation) <> 'object' then
    raise exception 'PVN_ROBUSTNESS_CONTINUATION' using errcode = '22023';
  end if;

  select c.result_snapshot
    into v_snapshot
    from public.calculations as c
   where c.id = p_calculation_id
     and c.user_id = v_user
   for update;

  if not found then
    raise exception 'PVN_ROBUSTNESS_NOT_FOUND' using errcode = '42501';
  end if;

  if v_snapshot is null or jsonb_typeof(v_snapshot) <> 'object' then
    v_snapshot := '{}'::jsonb;
  end if;

  v_continuation := v_snapshot -> 'robustnessContinuation';

  -- Already fully closed: do not reopen.
  if v_continuation is null or jsonb_typeof(v_continuation) <> 'object' then
    if p_kind = 'household' and jsonb_typeof(v_snapshot -> 'robustness') = 'object' then
      return jsonb_build_object(
        'status', 'already_complete',
        'kind', p_kind,
        'robustness', v_snapshot -> 'robustness',
        'wasserWasserRobustness', v_snapshot -> 'wasserWasserRobustness',
        'continuation', null
      );
    end if;
    if p_kind = 'wasserwasser'
       and jsonb_typeof(v_snapshot -> 'wasserWasserRobustness') = 'object' then
      return jsonb_build_object(
        'status', 'already_complete',
        'kind', p_kind,
        'robustness', v_snapshot -> 'robustness',
        'wasserWasserRobustness', v_snapshot -> 'wasserWasserRobustness',
        'continuation', null
      );
    end if;
    raise exception 'PVN_ROBUSTNESS_NOT_OPEN' using errcode = 'P0001';
  end if;

  if not private.robustness_continuation_matches(v_continuation, p_expected_continuation) then
    raise exception 'PVN_ROBUSTNESS_CONTINUATION_MISMATCH' using errcode = 'P0001';
  end if;

  v_household_count := (v_continuation ->> 'householdCount')::integer;
  v_ww_count := (v_continuation ->> 'wasserWasserCount')::integer;
  v_partial := coalesce(v_snapshot -> 'robustnessPartial', '{}'::jsonb);
  if jsonb_typeof(v_partial) <> 'object' then
    v_partial := '{}'::jsonb;
  end if;
  v_houses := coalesce(v_partial -> 'houses', '[]'::jsonb);
  v_ww := coalesce(v_partial -> 'wwProfiles', '[]'::jsonb);

  if p_kind = 'household' then
    if jsonb_array_length(v_houses) < v_household_count then
      raise exception 'PVN_ROBUSTNESS_INCOMPLETE' using errcode = 'P0001';
    end if;
    if coalesce((p_payload ->> 'cohortSize')::integer, -1) <> v_household_count then
      raise exception 'PVN_ROBUSTNESS_PAYLOAD' using errcode = '22023';
    end if;
    if jsonb_typeof(p_payload -> 'houses') <> 'array'
       or jsonb_array_length(p_payload -> 'houses') <> v_household_count then
      raise exception 'PVN_ROBUSTNESS_PAYLOAD' using errcode = '22023';
    end if;
    v_snapshot := v_snapshot || jsonb_build_object('robustness', p_payload);
  else
    if v_ww_count = 0 then
      raise exception 'PVN_ROBUSTNESS_NO_WW' using errcode = 'P0001';
    end if;
    if jsonb_array_length(v_ww) < v_ww_count then
      raise exception 'PVN_ROBUSTNESS_INCOMPLETE' using errcode = 'P0001';
    end if;
    if coalesce((p_payload ->> 'cohortSize')::integer, -1) <> v_ww_count then
      raise exception 'PVN_ROBUSTNESS_PAYLOAD' using errcode = '22023';
    end if;
    if jsonb_typeof(p_payload -> 'profiles') <> 'array'
       or jsonb_array_length(p_payload -> 'profiles') <> v_ww_count then
      raise exception 'PVN_ROBUSTNESS_PAYLOAD' using errcode = '22023';
    end if;
    v_snapshot := v_snapshot || jsonb_build_object('wasserWasserRobustness', p_payload);
  end if;

  v_household_done :=
    jsonb_typeof(v_snapshot -> 'robustness') = 'object'
    and jsonb_array_length(coalesce(v_partial -> 'houses', '[]'::jsonb)) >= v_household_count;
  v_ww_done :=
    v_ww_count = 0
    or (
      jsonb_typeof(v_snapshot -> 'wasserWasserRobustness') = 'object'
      and jsonb_array_length(coalesce(v_partial -> 'wwProfiles', '[]'::jsonb)) >= v_ww_count
    );

  if v_household_done and v_ww_done then
    v_snapshot := v_snapshot - 'robustnessContinuation' - 'robustnessPartial';
  end if;

  update public.calculations
     set result_snapshot = v_snapshot
   where id = p_calculation_id
     and user_id = v_user;

  return jsonb_build_object(
    'status', case when v_household_done and v_ww_done then 'complete' else 'partial' end,
    'kind', p_kind,
    'robustness', v_snapshot -> 'robustness',
    'wasserWasserRobustness', v_snapshot -> 'wasserWasserRobustness',
    'continuation', v_snapshot -> 'robustnessContinuation'
  );
end;
$$;

comment on function public.finalize_calculation_robustness_cohort(uuid, text, jsonb, jsonb) is
  'Stores a Node-built robustness cohort payload after merged rows are complete. Clears continuation only when every required cohort is finished.';

revoke all on function public.finalize_calculation_robustness_cohort(uuid, text, jsonb, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.finalize_calculation_robustness_cohort(uuid, text, jsonb, jsonb)
  to authenticated;
