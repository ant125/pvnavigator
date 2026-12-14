-- Source provenance for Speicherwert (B11 prerequisite 1,
-- docs/internal/speicherwert-model.md §8c).
--
-- A server-written record binds a SPEICHERGRENZE calculation and its owner
-- to the exact saved input, result snapshot, PV profile (format + SHA-256)
-- and versions. Digests are computed here from the stored values, so a
-- record cannot drift from what the database holds.
--
-- Writers: service_role only (the SPEICHERGRENZE server after a completed
-- calculation, and the trusted robustness continuation). Browser credentials
-- can neither read nor write the record. Owner-callable writes stay as they
-- are; any change they make to a bound field makes the record mismatch, so
-- Speicherwert asks for a new calculation (fail-safe, never laundered).
--
-- create_speicherwert_job verifies the record in the same transaction and
-- against the same rows it freezes. Missing → ..._SOURCE_PROVENANCE_MISSING,
-- mismatching → ..._SOURCE_PROVENANCE_MISMATCH (both: recalculation required).
--
-- The robustness merge/finalize bodies move unchanged into private *_for
-- functions that take the owner id; the public owner-callable functions keep
-- their signature, grants and behaviour (owner = auth.uid()). New *_trusted
-- variants (service_role) verify the previous record, merge, and re-issue the
-- record in one transaction; a missing or mismatching record is left as it is.
--
-- search_path is empty. Default EXECUTE grants are revoked after CREATE.

-- ---------------------------------------------------------------------------
-- Record table
-- ---------------------------------------------------------------------------

create table if not exists private.calculation_provenance (
  calculation_id uuid primary key
    references public.calculations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  format_version text not null,
  issued_by text not null,
  product_key text,
  input_sha256 text not null,
  result_snapshot_sha256 text not null,
  input_schema_version text,
  result_schema_version text,
  battery_model_version text,
  pv_weather_format text,
  pv_weather_sha256 text,
  issued_at timestamptz not null default now(),
  constraint calculation_provenance_format
    check (format_version = 'speicher-grenze-provenance/v1'),
  constraint calculation_provenance_issued_by
    check (issued_by in ('calculate', 'robustness')),
  constraint calculation_provenance_digests
    check (input_sha256 ~ '^[0-9a-f]{64}$' and result_snapshot_sha256 ~ '^[0-9a-f]{64}$'),
  constraint calculation_provenance_pv
    check ((pv_weather_format is null) = (pv_weather_sha256 is null)
           and (pv_weather_sha256 is null or pv_weather_sha256 ~ '^[0-9a-f]{64}$'))
);

alter table private.calculation_provenance enable row level security;
revoke all on table private.calculation_provenance from public, anon, authenticated, service_role;

comment on table private.calculation_provenance is
  'Server-written provenance of a SPEICHERGRENZE calculation (speicher-grenze-provenance/v1): owner, SQL-computed digests of input and result_snapshot, PV format and SHA-256, versions. Written only by service_role functions.';

-- ---------------------------------------------------------------------------
-- Helpers (private)
-- ---------------------------------------------------------------------------

create or replace function private.calculation_provenance_require_server(p_user_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'PVN_PROVENANCE_SERVER_ONLY' using errcode = '42501';
  end if;
  if p_user_id is null then
    raise exception 'PVN_PROVENANCE_UNAUTHENTICATED' using errcode = '42501';
  end if;
end;
$$;

-- Current state of the bound fields, computed from the stored rows. The
-- caller holds the calculation row lock; the PV row is locked here.
create or replace function private.calculation_provenance_current(p_calculation_id uuid)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_calc public.calculations;
  v_pv_format text;
  v_pv_sha text;
begin
  select * into v_calc from public.calculations where id = p_calculation_id;
  if not found then
    raise exception 'PVN_PROVENANCE_NOT_FOUND' using errcode = '42501';
  end if;
  select weather.format_version, weather.sha256
    into v_pv_format, v_pv_sha
    from private.calculation_pv_weather as weather
   where weather.calculation_id = p_calculation_id
   for share;
  return jsonb_build_object(
    'user_id', v_calc.user_id,
    'product_key', v_calc.product_key,
    'input_sha256', encode(extensions.digest(coalesce(v_calc.input, 'null'::jsonb)::text, 'sha256'), 'hex'),
    'result_snapshot_sha256',
      encode(extensions.digest(coalesce(v_calc.result_snapshot, 'null'::jsonb)::text, 'sha256'), 'hex'),
    'input_schema_version', v_calc.input_schema_version,
    'result_schema_version', v_calc.result_schema_version,
    'battery_model_version', v_calc.battery_model_version,
    'pv_weather_format', v_pv_format,
    'pv_weather_sha256', v_pv_sha
  );
end;
$$;

-- {status: valid | missing | mismatch, mismatched: [field, ...]}
create or replace function private.calculation_provenance_assess(p_calculation_id uuid)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_record private.calculation_provenance;
  v_recorded jsonb;
  v_current jsonb;
  v_mismatched jsonb;
begin
  select * into v_record
    from private.calculation_provenance
   where calculation_id = p_calculation_id;
  if not found then
    return jsonb_build_object('status', 'missing', 'mismatched', '[]'::jsonb);
  end if;
  v_current := private.calculation_provenance_current(p_calculation_id);
  v_recorded := jsonb_build_object(
    'user_id', v_record.user_id,
    'product_key', v_record.product_key,
    'input_sha256', v_record.input_sha256,
    'result_snapshot_sha256', v_record.result_snapshot_sha256,
    'input_schema_version', v_record.input_schema_version,
    'result_schema_version', v_record.result_schema_version,
    'battery_model_version', v_record.battery_model_version,
    'pv_weather_format', v_record.pv_weather_format,
    'pv_weather_sha256', v_record.pv_weather_sha256
  );
  select coalesce(jsonb_agg(cur.key order by cur.key), '[]'::jsonb)
    into v_mismatched
    from jsonb_each(v_current) as cur
   where cur.value is distinct from v_recorded -> cur.key;
  if v_record.format_version is distinct from 'speicher-grenze-provenance/v1' then
    v_mismatched := v_mismatched || '["format_version"]'::jsonb;
  end if;
  return jsonb_build_object(
    'status', case when jsonb_array_length(v_mismatched) = 0 then 'valid' else 'mismatch' end,
    'mismatched', v_mismatched
  );
end;
$$;

-- Writes (or replaces) the record from the current stored state.
create or replace function private.calculation_provenance_issue(
  p_calculation_id uuid,
  p_issued_by text
)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_current jsonb := private.calculation_provenance_current(p_calculation_id);
begin
  insert into private.calculation_provenance (
    calculation_id, user_id, format_version, issued_by, product_key,
    input_sha256, result_snapshot_sha256,
    input_schema_version, result_schema_version, battery_model_version,
    pv_weather_format, pv_weather_sha256, issued_at
  ) values (
    p_calculation_id, (v_current ->> 'user_id')::uuid, 'speicher-grenze-provenance/v1',
    p_issued_by, v_current ->> 'product_key',
    v_current ->> 'input_sha256', v_current ->> 'result_snapshot_sha256',
    v_current ->> 'input_schema_version', v_current ->> 'result_schema_version',
    v_current ->> 'battery_model_version',
    v_current ->> 'pv_weather_format', v_current ->> 'pv_weather_sha256', now()
  )
  on conflict (calculation_id) do update
    set user_id = excluded.user_id,
        format_version = excluded.format_version,
        issued_by = excluded.issued_by,
        product_key = excluded.product_key,
        input_sha256 = excluded.input_sha256,
        result_snapshot_sha256 = excluded.result_snapshot_sha256,
        input_schema_version = excluded.input_schema_version,
        result_schema_version = excluded.result_schema_version,
        battery_model_version = excluded.battery_model_version,
        pv_weather_format = excluded.pv_weather_format,
        pv_weather_sha256 = excluded.pv_weather_sha256,
        issued_at = excluded.issued_at;
  return v_current || jsonb_build_object('status', 'recorded', 'issued_by', p_issued_by);
end;
$$;

revoke all on function private.calculation_provenance_require_server(uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.calculation_provenance_current(uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.calculation_provenance_assess(uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.calculation_provenance_issue(uuid, text)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Writer: the SPEICHERGRENZE server after a completed calculation
-- ---------------------------------------------------------------------------

-- p_expected carries what the server itself wrote (input, result_snapshot,
-- the three versions, PV format + SHA-256 or null). The record is issued only
-- if the stored row and PV still equal it, so an edit racing the server
-- between its writes and this call is refused instead of being recorded.
create or replace function public.record_calculation_provenance(
  p_user_id uuid,
  p_calculation_id uuid,
  p_expected jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_calc public.calculations;
  v_pv_format text;
  v_pv_sha text;
begin
  perform private.calculation_provenance_require_server(p_user_id);

  select * into v_calc
    from public.calculations
   where id = p_calculation_id
     and user_id = p_user_id
   for update;
  if not found then
    raise exception 'PVN_PROVENANCE_NOT_FOUND' using errcode = '42501';
  end if;
  if v_calc.product_key is distinct from 'speicher_grenze' then
    raise exception 'PVN_PROVENANCE_PRODUCT' using errcode = '22023';
  end if;
  if jsonb_typeof(p_expected) is distinct from 'object'
     or jsonb_typeof(p_expected -> 'input') is distinct from 'object'
     or jsonb_typeof(p_expected -> 'result_snapshot') is distinct from 'object' then
    raise exception 'PVN_PROVENANCE_EXPECTED' using errcode = '22023';
  end if;

  if v_calc.input is distinct from p_expected -> 'input'
     or v_calc.result_snapshot is distinct from p_expected -> 'result_snapshot'
     or v_calc.input_schema_version is distinct from p_expected ->> 'input_schema_version'
     or v_calc.result_schema_version is distinct from p_expected ->> 'result_schema_version'
     or v_calc.battery_model_version is distinct from p_expected ->> 'battery_model_version' then
    raise exception 'PVN_PROVENANCE_SOURCE_CHANGED' using errcode = '22023';
  end if;

  select weather.format_version, weather.sha256
    into v_pv_format, v_pv_sha
    from private.calculation_pv_weather as weather
   where weather.calculation_id = v_calc.id
   for share;
  if v_pv_format is distinct from p_expected ->> 'pv_weather_format'
     or v_pv_sha is distinct from p_expected ->> 'pv_weather_sha256' then
    raise exception 'PVN_PROVENANCE_PV_CHANGED' using errcode = '22023';
  end if;

  return private.calculation_provenance_issue(v_calc.id, 'calculate');
end;
$$;

comment on function public.record_calculation_provenance(uuid, uuid, jsonb) is
  'Server-only. Issues the provenance record of a completed SPEICHERGRENZE calculation owned by p_user_id, if the stored row and PV equal what the server wrote (p_expected).';

revoke all on function public.record_calculation_provenance(uuid, uuid, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.record_calculation_provenance(uuid, uuid, jsonb)
  to service_role;

-- Server-only status read (Speicherwert checks it before building a job).
create or replace function public.check_calculation_provenance(
  p_user_id uuid,
  p_calculation_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.calculation_provenance_require_server(p_user_id);
  perform 1
     from public.calculations
    where id = p_calculation_id
      and user_id = p_user_id
    for share;
  if not found then
    raise exception 'PVN_PROVENANCE_NOT_FOUND' using errcode = '42501';
  end if;
  return private.calculation_provenance_assess(p_calculation_id);
end;
$$;

comment on function public.check_calculation_provenance(uuid, uuid) is
  'Server-only. Provenance status of a calculation owned by p_user_id: valid, missing or mismatch (with the mismatching fields).';

revoke all on function public.check_calculation_provenance(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.check_calculation_provenance(uuid, uuid)
  to service_role;

-- ---------------------------------------------------------------------------
-- Robustness merge/finalize: bodies moved verbatim into private *_for
-- functions (only change: the owner comes from p_user instead of auth.uid()).
-- ---------------------------------------------------------------------------

create or replace function private.merge_calculation_robustness_batch_for(
  p_user uuid,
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
set search_path = ''
as $$
declare
  v_user uuid := p_user;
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

revoke all on function private.merge_calculation_robustness_batch_for(
  uuid, uuid, text, integer, jsonb, jsonb, jsonb, jsonb
) from public, anon, authenticated, service_role;

create or replace function private.finalize_calculation_robustness_cohort_for(
  p_user uuid,
  p_calculation_id uuid,
  p_kind text,
  p_payload jsonb,
  p_expected_continuation jsonb
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid := p_user;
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

revoke all on function private.finalize_calculation_robustness_cohort_for(
  uuid, uuid, text, jsonb, jsonb
) from public, anon, authenticated, service_role;

-- Owner-callable functions: same signature, grants and behaviour as before.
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
begin
  return private.merge_calculation_robustness_batch_for(
    auth.uid(), p_calculation_id, p_kind, p_offset, p_incoming,
    p_expected_keys, p_cohort_key_order, p_expected_continuation
  );
end;
$$;

revoke all on function public.merge_calculation_robustness_batch(uuid, text, integer, jsonb, jsonb, jsonb, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.merge_calculation_robustness_batch(uuid, text, integer, jsonb, jsonb, jsonb, jsonb)
  to authenticated;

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
begin
  return private.finalize_calculation_robustness_cohort_for(
    auth.uid(), p_calculation_id, p_kind, p_payload, p_expected_continuation
  );
end;
$$;

revoke all on function public.finalize_calculation_robustness_cohort(uuid, text, jsonb, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.finalize_calculation_robustness_cohort(uuid, text, jsonb, jsonb)
  to authenticated;

-- Trusted variants (service_role): verify the previous record, update the
-- snapshot, re-issue the record, all under one row lock and transaction.
-- A valid record is renewed; a missing or mismatching one stays as it is,
-- so the continuation never turns an unbound or edited source into a valid
-- one. The result carries 'provenance': renewed | missing | mismatch.
create or replace function public.merge_calculation_robustness_batch_trusted(
  p_user_id uuid,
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
  v_before jsonb;
  v_result jsonb;
begin
  perform private.calculation_provenance_require_server(p_user_id);
  perform 1
     from public.calculations
    where id = p_calculation_id
      and user_id = p_user_id
    for update;
  if not found then
    raise exception 'PVN_ROBUSTNESS_NOT_FOUND' using errcode = '42501';
  end if;
  v_before := private.calculation_provenance_assess(p_calculation_id);
  v_result := private.merge_calculation_robustness_batch_for(
    p_user_id, p_calculation_id, p_kind, p_offset, p_incoming,
    p_expected_keys, p_cohort_key_order, p_expected_continuation
  );
  if v_before ->> 'status' = 'valid' then
    perform private.calculation_provenance_issue(p_calculation_id, 'robustness');
    return v_result || jsonb_build_object('provenance', 'renewed');
  end if;
  return v_result || jsonb_build_object('provenance', v_before ->> 'status');
end;
$$;

comment on function public.merge_calculation_robustness_batch_trusted(uuid, uuid, text, integer, jsonb, jsonb, jsonb, jsonb) is
  'Server-only. merge_calculation_robustness_batch for the verified owner p_user_id; renews a valid provenance record in the same transaction.';

revoke all on function public.merge_calculation_robustness_batch_trusted(uuid, uuid, text, integer, jsonb, jsonb, jsonb, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.merge_calculation_robustness_batch_trusted(uuid, uuid, text, integer, jsonb, jsonb, jsonb, jsonb)
  to service_role;

create or replace function public.finalize_calculation_robustness_cohort_trusted(
  p_user_id uuid,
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
  v_before jsonb;
  v_result jsonb;
begin
  perform private.calculation_provenance_require_server(p_user_id);
  perform 1
     from public.calculations
    where id = p_calculation_id
      and user_id = p_user_id
    for update;
  if not found then
    raise exception 'PVN_ROBUSTNESS_NOT_FOUND' using errcode = '42501';
  end if;
  v_before := private.calculation_provenance_assess(p_calculation_id);
  v_result := private.finalize_calculation_robustness_cohort_for(
    p_user_id, p_calculation_id, p_kind, p_payload, p_expected_continuation
  );
  if v_before ->> 'status' = 'valid' then
    perform private.calculation_provenance_issue(p_calculation_id, 'robustness');
    return v_result || jsonb_build_object('provenance', 'renewed');
  end if;
  return v_result || jsonb_build_object('provenance', v_before ->> 'status');
end;
$$;

comment on function public.finalize_calculation_robustness_cohort_trusted(uuid, uuid, text, jsonb, jsonb) is
  'Server-only. finalize_calculation_robustness_cohort for the verified owner p_user_id; renews a valid provenance record in the same transaction.';

revoke all on function public.finalize_calculation_robustness_cohort_trusted(uuid, uuid, text, jsonb, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.finalize_calculation_robustness_cohort_trusted(uuid, uuid, text, jsonb, jsonb)
  to service_role;

-- ---------------------------------------------------------------------------
-- create_speicherwert_job: unchanged except the provenance check (first
-- source rule after ownership and product) and the PV row lock.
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

  -- Provenance (B11): the source must carry the server-written record, and
  -- the record must match the rows frozen below (same transaction; source
  -- row FOR SHARE above, PV row FOR SHARE inside the assessment). Checked
  -- before any other source rule, so an edited source never reaches them.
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

  -- Job input shape. Semantics (scenario mapping, PV decoding) live in TS;
  -- here only identity, source equality and the fixed v1 axes are checked.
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
     or jsonb_typeof(v_sim -> 'capacityCurveId') is distinct from 'string'
     or jsonb_typeof(v_sim -> 'capacitySampling') is distinct from 'string'
     or jsonb_typeof(v_sim -> 'backupReserveKwh') is distinct from 'number'
     or jsonb_typeof(v_sim -> 'chunkOperatingYears') is distinct from 'number'
     or jsonb_typeof(v_sim -> 'nominalCapacitiesKwh') is distinct from 'array' then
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

  -- PV: v1 requires the profile stored with the source calculation.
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

  insert into private.speicherwert_jobs (
    user_id, source_calculation_id, job_input, job_input_sha256,
    source_reuse_policy_id, source_result_schema_version,
    source_battery_model_version, source_zero_storage_baseline_version,
    source_ev_first, source_input, source_household_load_pipeline,
    source_snapshot_sha256,
    battery_model_version, zero_storage_baseline_version,
    capacity_curve_id, capacity_sampling, backup_reserve_kwh,
    nominal_capacities_kwh, operating_years, weather_years,
    chunk_operating_years, pv_source, pv_sha256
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
    v_chunk, v_pv_source, v_source_pv_sha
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
  'Server-only. Creates (or returns the identical existing) Speicherwert job for a source calculation owned by p_user_id (verified by the server). Requires a valid source provenance record, enforces source reuse policy v1 and pins the stored source PV.';

revoke all on function public.create_speicherwert_job(uuid, uuid, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.create_speicherwert_job(uuid, uuid, jsonb)
  to service_role;
