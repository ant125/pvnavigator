-- Local check for list_speicherwert_evaluations and
-- check_speicherwert_eligibility (migration
-- 20261217120000_account_report_summaries.sql).
-- One transaction, always rolled back. Two accounts, A and B.
--
-- Covers: grants (list: authenticated only; check: service_role only);
-- newest pricing and count per source, pending jobs and jobs without pricing
-- left out, tariff in ct/kWh; owner scope (B sees only its own, anon is
-- refused); eligibility verdict and reason for usable, outdated schema,
-- outdated battery model, legacy EV-first baseline, unknown marker with a
-- valid record (invalid), unknown marker without a record (recalculation),
-- missing record, edited row, missing PV; foreign, unknown and other-product
-- ids left out; batch limit; nothing is written.

\set ON_ERROR_STOP on
begin;

do $$
declare
  v_a uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_list regprocedure := 'public.list_speicherwert_evaluations()'::regprocedure;
  v_check regprocedure := 'public.check_speicherwert_eligibility(uuid,uuid[])'::regprocedure;
  v_gzip bytea := decode('H4sIAAAAAAAAEysuSM1Mzkgt0k0vSs2rStWtTE0s0i1OLcpMLdYvMwQAjtiFMR4AAAA=', 'base64');
  v_sha text := 'ad29b2c28ef42e43d09ffd95a321d5ca8bce9eabcf7a9736695d7aedf86797a7';
  v_hex text := repeat('ab', 32);
  v_input jsonb := '{"annualConsumptionKWh":4000,"pvSystemKwP":8,"ev":{"enabled":false}}';
  v_snap jsonb := '{"householdLoadPipeline":"h25-dynamised","ev":{"enabled":false}}';
  v_ev_input jsonb := '{"annualConsumptionKWh":4000,"pvSystemKwP":8,"ev":{"enabled":true,"chargingStrategy":"pv-surplus"}}';
  v_ev_snap jsonb := '{"householdLoadPipeline":"h25-dynamised","ev":{"enabled":true}}';
  c_eval uuid := gen_random_uuid();
  c_pending uuid := gen_random_uuid();
  c_unpriced uuid := gen_random_uuid();
  c_valid uuid := gen_random_uuid();
  c_schema uuid := gen_random_uuid();
  c_model uuid := gen_random_uuid();
  c_legacy uuid := gen_random_uuid();
  c_v3 uuid := gen_random_uuid();
  c_v3_no_load uuid := gen_random_uuid();
  c_unknown uuid := gen_random_uuid();
  c_unknown_norecord uuid := gen_random_uuid();
  c_missing uuid := gen_random_uuid();
  c_edited uuid := gen_random_uuid();
  c_no_pv uuid := gen_random_uuid();
  c_other_product uuid := gen_random_uuid();
  c_foreign uuid := gen_random_uuid();
  j_eval uuid := gen_random_uuid();
  j_eval_old uuid := gen_random_uuid();
  j_pending uuid := gen_random_uuid();
  j_unpriced uuid := gen_random_uuid();
  j_foreign uuid := gen_random_uuid();
  p_newest uuid := gen_random_uuid();
  v_before text;
  v_after text;
  v_rows jsonb;
  v_row jsonb;
  v_result jsonb;
  v_item jsonb;
  v_expected jsonb;
  v_key text;
begin
  if has_function_privilege('public', v_list, 'EXECUTE')
     or has_function_privilege('anon', v_list, 'EXECUTE')
     or has_function_privilege('service_role', v_list, 'EXECUTE')
     or not has_function_privilege('authenticated', v_list, 'EXECUTE') then
    raise exception 'list_speicherwert_evaluations must be executable by authenticated only';
  end if;
  if has_function_privilege('public', v_check, 'EXECUTE')
     or has_function_privilege('anon', v_check, 'EXECUTE')
     or has_function_privilege('authenticated', v_check, 'EXECUTE')
     or not has_function_privilege('service_role', v_check, 'EXECUTE') then
    raise exception 'check_speicherwert_eligibility must be executable by service_role only';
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
    from (values (v_a, 'report-summaries-a@example.com'), (v_b, 'report-summaries-b@example.com')) as users(id, email);

  insert into public.calculations (
    id, user_id, product_key, name, input, result_snapshot,
    input_schema_version, result_schema_version, battery_model_version
  )
  select id, owner, product, 'Kontoübersicht', input, snap,
         'speicher-grenze-input/v1', schema, model
    from (values
      (c_eval, v_a, 'speicher_grenze', v_input, v_snap, 'speicher-grenze-result/v3', '1.3.1'),
      (c_pending, v_a, 'speicher_grenze', v_input, v_snap, 'speicher-grenze-result/v3', '1.3.1'),
      (c_unpriced, v_a, 'speicher_grenze', v_input, v_snap, 'speicher-grenze-result/v3', '1.3.1'),
      (c_valid, v_a, 'speicher_grenze', v_input, v_snap, 'speicher-grenze-result/v3', '1.3.1'),
      (c_schema, v_a, 'speicher_grenze', v_input, v_snap, 'speicher-grenze-result/v2', '1.3.1'),
      (c_model, v_a, 'speicher_grenze', v_input, v_snap, 'speicher-grenze-result/v3', '1.1.0'),
      (c_legacy, v_a, 'speicher_grenze', v_ev_input, v_ev_snap, 'speicher-grenze-result/v3', '1.3.1'),
      (c_v3, v_a, 'speicher_grenze', v_ev_input,
        v_ev_snap || '{"zero_storage_baseline_version":"zero-storage-baseline/v3","speicherGrenz":{"averageLoadWithoutStorageKwhAnnual":7200}}',
        'speicher-grenze-result/v3', '1.3.1'),
      (c_v3_no_load, v_a, 'speicher_grenze', v_ev_input,
        v_ev_snap || '{"zero_storage_baseline_version":"zero-storage-baseline/v3"}', 'speicher-grenze-result/v3', '1.3.1'),
      (c_unknown, v_a, 'speicher_grenze', v_input,
        v_snap || '{"zero_storage_baseline_version":"zero-storage-baseline/v9"}', 'speicher-grenze-result/v3', '1.3.1'),
      (c_unknown_norecord, v_a, 'speicher_grenze', v_input,
        v_snap || '{"zero_storage_baseline_version":"zero-storage-baseline/v9"}', 'speicher-grenze-result/v3', '1.3.1'),
      (c_missing, v_a, 'speicher_grenze', v_input, v_snap, 'speicher-grenze-result/v3', '1.3.1'),
      (c_edited, v_a, 'speicher_grenze', v_input, v_snap, 'speicher-grenze-result/v3', '1.3.1'),
      (c_no_pv, v_a, 'speicher_grenze', v_input, v_snap, 'speicher-grenze-result/v3', '1.3.1'),
      (c_other_product, v_a, 'wirtschaftlichkeit', v_input, v_snap, 'speicher-grenze-result/v3', '1.3.1'),
      (c_foreign, v_b, 'speicher_grenze', v_input, v_snap, 'speicher-grenze-result/v3', '1.3.1')
    ) as t(id, owner, product, input, snap, schema, model);

  insert into private.calculation_pv_weather (
    calculation_id, format_version, payload, sha256, uncompressed_bytes, compressed_bytes
  )
  select id, 'speicher-grenze-pv-weather/v1', v_gzip, v_sha, 30, octet_length(v_gzip)
    from unnest(array[c_eval, c_pending, c_unpriced, c_valid, c_schema, c_model, c_legacy, c_v3, c_v3_no_load, c_unknown,
                      c_unknown_norecord, c_missing, c_edited, c_foreign]) as t(id);

  perform private.calculation_provenance_issue(id, 'calculate')
     from unnest(array[c_eval, c_pending, c_unpriced, c_valid, c_schema, c_model, c_legacy, c_v3, c_v3_no_load, c_unknown,
                       c_edited, c_no_pv, c_foreign]) as t(id);
  update public.calculations set input = v_input || '{"pvSystemKwP":9}'::jsonb where id = c_edited;

  -- Jobs as the trusted writer leaves them (direct insert: the ledger content is not under test).
  insert into private.speicherwert_jobs (
    id, user_id, source_calculation_id, status, job_input, job_input_sha256, job_reuse_sha256,
    source_reuse_policy_id, source_result_schema_version, source_battery_model_version,
    source_zero_storage_baseline_version, source_ev_first, source_input, source_household_load_pipeline,
    source_snapshot_sha256, battery_model_version, zero_storage_baseline_version, capacity_curve_id,
    capacity_sampling, backup_reserve_kwh, nominal_capacities_kwh, operating_years, weather_years,
    chunk_operating_years, pv_sha256, header_format_version, header_payload, header_sha256,
    header_content_sha256, header_uncompressed_bytes, ledger_sha256, validation, completed_at, created_at
  )
  select id, owner, source, status, jsonb_build_object('n', n), md5(n::text) || md5(n::text), v_hex,
         'speicherwert-source-reuse/v1', 'speicher-grenze-result/v3', '1.3.1', null, false, v_input,
         'h25-dynamised', v_hex, '1.3.1', 'zero-storage-baseline/v2', 'linear-100-80-70/v1', 'fixed',
         0, '{3}', array[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15],
         array[2006,2007,2008,2009,2010,2011,2012,2013,2014,2015,2016,2017,2018,2019,2020], 5, v_sha,
         case when status = 'complete' then 'speicherwert-ledger-header/v1' end,
         case when status = 'complete' then v_gzip end,
         case when status = 'complete' then v_hex end,
         case when status = 'complete' then v_hex end,
         case when status = 'complete' then 30 end,
         case when status = 'complete' then v_hex end,
         case when status = 'complete' then '{}'::jsonb end,
         case when status = 'complete' then now() end,
         now() - make_interval(days => n)
    from (values
      (j_eval, v_a, c_eval, 'complete', 1),
      (j_eval_old, v_a, c_eval, 'complete', 2),
      (j_pending, v_a, c_pending, 'pending', 3),
      (j_unpriced, v_a, c_unpriced, 'complete', 4),
      (j_foreign, v_b, c_foreign, 'complete', 5)
    ) as t(id, owner, source, status, n);

  -- Four pricings of c_eval over two completed jobs; the newest is p_newest.
  insert into private.speicherwert_pricings (
    id, job_id, economics_version, assumptions, assumptions_sha256, ledger_sha256, format_version,
    payload, sha256, content_sha256, uncompressed_bytes, compressed_bytes, created_at
  )
  select id, job, 'speicherwert-economics/v1', assumptions, md5(assumptions::text) || md5(assumptions::text),
         v_hex, 'speicherwert-pricing-result/v1', v_gzip, v_hex, v_hex, 30, octet_length(v_gzip), at
    from (values
      (gen_random_uuid(), j_eval_old, '{"importTariff":{"grossVariablePriceEurPerKwh":0.30},"feedInTariff":{"segments":[{"fromOperatingYear":1,"toOperatingYear":15,"eurPerKwh":0.08}]}}'::jsonb, now() - interval '3 days'),
      (gen_random_uuid(), j_eval, '{"importTariff":{"grossVariablePriceEurPerKwh":0.31},"feedInTariff":{"segments":[{"fromOperatingYear":1,"toOperatingYear":15,"eurPerKwh":0.08}]}}'::jsonb, now() - interval '2 days'),
      (p_newest, j_eval, '{"importTariff":{"grossVariablePriceEurPerKwh":0.3255},"feedInTariff":{"segments":[{"fromOperatingYear":1,"toOperatingYear":15,"eurPerKwh":0.0786}]}}'::jsonb, now() - interval '1 hour'),
      (gen_random_uuid(), j_eval, '{"importTariff":{"grossVariablePriceEurPerKwh":0.29},"feedInTariff":{"segments":[{"fromOperatingYear":1,"toOperatingYear":10,"eurPerKwh":0.08},{"fromOperatingYear":11,"toOperatingYear":15,"eurPerKwh":0.0}]}}'::jsonb, now() - interval '1 day'),
      (gen_random_uuid(), j_foreign, '{"importTariff":{"grossVariablePriceEurPerKwh":0.40},"feedInTariff":{"segments":[{"fromOperatingYear":1,"toOperatingYear":15,"eurPerKwh":0.07}]}}'::jsonb, now())
    ) as t(id, job, assumptions, at);

  select md5(
      (select string_agg(p::text, ',' order by p.calculation_id) from private.calculation_provenance as p)
      || (select string_agg(j.id::text || j.xmin::text, ',' order by j.id) from private.speicherwert_jobs as j)
      || (select string_agg(r.id::text || r.xmin::text, ',' order by r.id) from private.speicherwert_pricings as r)
      || (select string_agg(c.id::text || c.xmin::text, ',' order by c.id) from public.calculations as c))
    into v_before;

  -- ---- list_speicherwert_evaluations as A ----
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  select coalesce(jsonb_agg(to_jsonb(e)), '[]'::jsonb) into v_rows from public.list_speicherwert_evaluations() as e;
  if jsonb_array_length(v_rows) <> 1 then
    raise exception 'A must see exactly the one evaluated source, got %', v_rows;
  end if;
  v_row := v_rows -> 0;
  if (v_row ->> 'source_calculation_id')::uuid <> c_eval
     or (v_row ->> 'job_id')::uuid <> j_eval
     or (v_row ->> 'pricing_id')::uuid <> p_newest
     or (v_row ->> 'evaluation_count')::int <> 4
     or (v_row ->> 'import_ct_per_kwh')::numeric <> 32.55
     or (v_row ->> 'feed_in_ct_per_kwh')::numeric <> 7.86 then
    raise exception 'wrong newest evaluation: %', v_row;
  end if;

  -- ---- as B: only its own ----
  perform set_config('request.jwt.claim.sub', v_b::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_b, 'role', 'authenticated')::text, true);
  select coalesce(jsonb_agg(to_jsonb(e)), '[]'::jsonb) into v_rows from public.list_speicherwert_evaluations() as e;
  if jsonb_array_length(v_rows) <> 1 or (v_rows -> 0 ->> 'source_calculation_id')::uuid <> c_foreign then
    raise exception 'B must see only its own evaluation, got %', v_rows;
  end if;

  -- ---- without a user ----
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  begin
    perform * from public.list_speicherwert_evaluations();
    raise exception 'a call without a user was accepted';
  exception when insufficient_privilege then null;
  end;
  execute 'reset role';

  -- ---- check_speicherwert_eligibility as the trusted server ----
  begin
    execute 'set local role authenticated';
    perform public.check_speicherwert_eligibility(v_a, array[c_valid]);
    raise exception 'authenticated executed the server-only check';
  exception when insufficient_privilege then
    execute 'reset role';
  end;

  execute 'set local role service_role';
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  v_result := public.check_speicherwert_eligibility(v_a, array[
    c_valid, c_schema, c_model, c_legacy, c_v3, c_v3_no_load, c_unknown, c_unknown_norecord, c_missing, c_edited, c_no_pv,
    c_other_product, c_foreign, gen_random_uuid()]);
  v_expected := jsonb_build_object(
    c_valid, '{"status":"usable","reason":null}'::jsonb,
    c_schema, '{"status":"recalculation-required","reason":"result-schema-version"}'::jsonb,
    c_model, '{"status":"recalculation-required","reason":"battery-model-version"}'::jsonb,
    c_legacy, '{"status":"recalculation-required","reason":"legacy-ev-first-baseline"}'::jsonb,
    c_v3, '{"status":"usable","reason":null}'::jsonb,
    c_v3_no_load, '{"status":"invalid","reason":null}'::jsonb,
    c_unknown, '{"status":"invalid","reason":null}'::jsonb,
    c_unknown_norecord, '{"status":"recalculation-required","reason":"source-provenance-missing"}'::jsonb,
    c_missing, '{"status":"recalculation-required","reason":"source-provenance-missing"}'::jsonb,
    c_edited, '{"status":"recalculation-required","reason":"source-provenance-mismatch"}'::jsonb,
    c_no_pv, '{"status":"recalculation-required","reason":"source-pv-missing"}'::jsonb
  );
  if jsonb_array_length(v_result) <> 11 then
    raise exception 'expected the 11 own SPEICHERGRENZE calculations, got %', v_result;
  end if;
  for v_key in select jsonb_object_keys(v_expected) loop
    select item into v_item from jsonb_array_elements(v_result) as item
     where item ->> 'calculation_id' = v_key;
    if v_item is null
       or v_item -> 'status' is distinct from v_expected -> v_key -> 'status'
       or v_item -> 'reason' is distinct from v_expected -> v_key -> 'reason' then
      raise exception 'calculation %: expected %, got %', v_key, v_expected -> v_key, v_item;
    end if;
  end loop;

  if public.check_speicherwert_eligibility(v_a, '{}'::uuid[]) <> '[]'::jsonb then
    raise exception 'empty batch must answer an empty list';
  end if;
  begin
    perform public.check_speicherwert_eligibility(v_a, array(select gen_random_uuid() from generate_series(1, 51)));
    raise exception 'a batch of 51 was accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.check_speicherwert_eligibility(null, array[c_valid]);
    raise exception 'a check without a user was accepted';
  exception when insufficient_privilege then null;
  end;
  execute 'reset role';

  select md5(
      (select string_agg(p::text, ',' order by p.calculation_id) from private.calculation_provenance as p)
      || (select string_agg(j.id::text || j.xmin::text, ',' order by j.id) from private.speicherwert_jobs as j)
      || (select string_agg(r.id::text || r.xmin::text, ',' order by r.id) from private.speicherwert_pricings as r)
      || (select string_agg(c.id::text || c.xmin::text, ',' order by c.id) from public.calculations as c))
    into v_after;
  if v_after is distinct from v_before then
    raise exception 'a read changed stored rows';
  end if;
  raise notice 'account report summaries: all checks passed';
end;
$$;

rollback;
