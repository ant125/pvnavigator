-- Local check for check_speicherwert_sources (migration
-- 20261216120000_speicherwert_source_check_batch.sql).
-- One transaction, always rolled back. Two accounts, A and B.
--
-- Covers: service_role only; same status as check_calculation_provenance for
-- valid, missing and mismatching sources; PV presence; foreign and unknown
-- ids are left out; batch limit; nothing is written.

\set ON_ERROR_STOP on
begin;

do $$
declare
  v_a uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_fn regprocedure := 'public.check_speicherwert_sources(uuid,uuid[])'::regprocedure;
  v_gzip text := 'H4sIAAAAAAAAEysuSM1Mzkgt0k0vSs2rStWtTE0s0i1OLcpMLdYvMwQAjtiFMR4AAAA=';
  v_sha text := 'ad29b2c28ef42e43d09ffd95a321d5ca8bce9eabcf7a9736695d7aedf86797a7';
  v_format text := 'speicher-grenze-pv-weather/v1';
  v_input jsonb := '{"annualConsumptionKWh":4000,"pvSystemKwP":8,"ev":{"enabled":false}}';
  v_snap jsonb := '{"householdLoadPipeline":"h25-dynamised","ev":{"enabled":false}}';
  c_valid uuid := gen_random_uuid();
  c_no_pv uuid := gen_random_uuid();
  c_missing uuid := gen_random_uuid();
  c_edited uuid := gen_random_uuid();
  c_foreign uuid := gen_random_uuid();
  v_id uuid;
  v_result jsonb;
  v_item jsonb;
  v_single jsonb;
  v_records text;
begin
  if has_function_privilege('public', v_fn, 'EXECUTE')
     or has_function_privilege('anon', v_fn, 'EXECUTE')
     or has_function_privilege('authenticated', v_fn, 'EXECUTE')
     or not has_function_privilege('service_role', v_fn, 'EXECUTE') then
    raise exception 'check_speicherwert_sources must be executable by service_role only';
  end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  )
  select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
         email, extensions.crypt('TestNutzer-2026!', extensions.gen_salt('bf')), now(),
         '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(),
         '', '', '', ''
    from (values (v_a, 'source-batch-a@example.com'), (v_b, 'source-batch-b@example.com')) as users(id, email);

  insert into public.calculations (
    id, user_id, product_key, name, input, result_snapshot,
    input_schema_version, result_schema_version, battery_model_version
  )
  select id, owner, 'speicher_grenze', 'Quellenprüfung', v_input, v_snap,
         'speicher-grenze-input/v1', 'speicher-grenze-result/v3', '1.2.0'
    from (values (c_valid, v_a), (c_no_pv, v_a), (c_missing, v_a), (c_edited, v_a), (c_foreign, v_b)) as t(id, owner);
  insert into private.calculation_pv_weather (
    calculation_id, format_version, payload, sha256, uncompressed_bytes, compressed_bytes
  )
  select id, v_format, decode(v_gzip, 'base64'), v_sha, 30, octet_length(decode(v_gzip, 'base64'))
    from unnest(array[c_valid, c_missing, c_edited, c_foreign]) as t(id);

  -- Records as the SPEICHERGRENZE server issues them.
  perform private.calculation_provenance_issue(id, 'calculate')
     from unnest(array[c_valid, c_no_pv, c_edited, c_foreign]) as t(id);
  update public.calculations set input = v_input || '{"pvSystemKwP":9}'::jsonb where id = c_edited;

  select md5(string_agg(p::text, ',' order by p.calculation_id)) into v_records
    from private.calculation_provenance as p;

  execute 'set local role service_role';
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  v_result := public.check_speicherwert_sources(
    v_a, array[c_valid, c_no_pv, c_missing, c_edited, c_foreign, gen_random_uuid()]);
  if jsonb_array_length(v_result) <> 4 then
    raise exception 'expected the 4 own calculations, got %', v_result;
  end if;
  if v_result::text like '%' || c_foreign::text || '%' then
    raise exception 'a foreign calculation was reported';
  end if;
  foreach v_id in array array[c_valid, c_no_pv, c_missing, c_edited] loop
    select item into v_item from jsonb_array_elements(v_result) as item
     where item ->> 'calculation_id' = v_id::text;
    v_single := public.check_calculation_provenance(v_a, v_id);
    if v_item -> 'status' is distinct from v_single -> 'status'
       or v_item -> 'mismatched' is distinct from v_single -> 'mismatched' then
      raise exception 'batch % differs from single check %', v_item, v_single;
    end if;
    if (v_item ->> 'pv_weather_stored')::boolean is distinct from (v_id <> c_no_pv) then
      raise exception 'wrong PV presence: %', v_item;
    end if;
    if v_item ->> 'status' is distinct from
       (case v_id when c_missing then 'missing' when c_edited then 'mismatch' else 'valid' end) then
      raise exception 'wrong status: %', v_item;
    end if;
  end loop;

  if public.check_speicherwert_sources(v_a, '{}'::uuid[]) <> '[]'::jsonb then
    raise exception 'empty batch must answer an empty list';
  end if;
  begin
    perform public.check_speicherwert_sources(v_a, array(select gen_random_uuid() from generate_series(1, 51)));
    raise exception 'a batch of 51 was accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.check_speicherwert_sources(null, array[c_valid]);
    raise exception 'a batch without a user was accepted';
  exception when insufficient_privilege then null;
  end;

  execute 'reset role';
  if v_records is distinct from (
    select md5(string_agg(p::text, ',' order by p.calculation_id)) from private.calculation_provenance as p) then
    raise exception 'the check changed provenance records';
  end if;
  raise notice 'check_speicherwert_sources: all checks passed';
end;
$$;

rollback;
