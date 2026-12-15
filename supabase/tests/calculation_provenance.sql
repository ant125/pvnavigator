-- Local check for the SPEICHERGRENZE source provenance record (B11
-- prerequisite 1, migration 20261214120000_calculation_provenance.sql).
-- One transaction, always rolled back. Two accounts, A and B.
--
-- Covers: privileges (record, status read and trusted robustness writes are
-- service_role only; the record table is not readable by any client role),
-- issuing against what the server wrote (race refused), a valid source
-- (job created), source edits before job creation by the owner's browser
-- session (input, snapshot, version, PV replaced, PV added → mismatch →
-- PROVENANCE_MISMATCH), missing provenance (→ PROVENANCE_MISSING), a valid
-- robustness update through the trusted path (snapshot and record renewed
-- atomically; a job can be created afterwards), no laundering (owner merge
-- breaks the record; trusted merge leaves missing/mismatching records as
-- they are), atomicity on a failing trusted merge, owner checks, cascade,
-- untouched foreign rows.

\set ON_ERROR_STOP on
begin;

do $$
declare
  v_a uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_before text;
  v_result jsonb;
  v_status jsonb;
  v_snapshot_sha text;
  v_fn text;
  v_gzip_a text := 'H4sIAAAAAAAAEysuSM1Mzkgt0k0vSs2rStWtTE0s0i1OLcpMLdYvMwQAjtiFMR4AAAA=';
  v_sha_a text := 'ad29b2c28ef42e43d09ffd95a321d5ca8bce9eabcf7a9736695d7aedf86797a7';
  v_gzip_b text := 'H4sIAAAAAAAAEysuSM1Mzkgt0k0vSs2rStWtTE0s0i1OLcpMLdYvM9QtSi3ISUxOTQEA7WuVACcAAAA=';
  v_sha_b text := 'ff82c8f4966cf87540fbf4411185b3a7ee0de5d3a38423ab58f6e69c7cf19379';
  v_pv_format text := 'speicher-grenze-pv-weather/v1';
  v_input jsonb := '{"annualConsumptionKWh":4000,"pvSystemKwP":8,"ev":{"enabled":false}}';
  v_snap jsonb := '{"householdLoadPipeline":"h25-dynamised","ev":{"enabled":false}}';
  v_cont jsonb := jsonb_build_object(
    'batchSize', 4, 'householdCount', 8, 'wasserWasserCount', 0,
    'bdewTechnicalSizeKwh', 10, 'energyCapacityKwh', 8, 'productionTechnicalSizeKwh', null);
  v_order jsonb := '["H0","H1","H2","H3","H4","H5","H6","H7"]';
  v_keys_0 jsonb := '["H0","H1","H2","H3"]';
  v_incoming_0 jsonb;
  c_ok uuid; c_edit_input uuid; c_edit_snap uuid; c_edit_version uuid;
  c_pv_replaced uuid; c_pv_added uuid; c_none uuid; c_race uuid;
  c_robust uuid; c_robust_owner uuid; c_robust_none uuid; c_robust_edited uuid;
  c_b uuid;
begin
  select md5(coalesce(string_agg(
           id::text || '|' || updated_at::text || '|' || md5(result_snapshot::text),
           ',' order by id), ''))
    into v_before
    from public.calculations;

  -- -------------------------------------------------------------------------
  -- Privileges
  -- -------------------------------------------------------------------------
  foreach v_fn in array array[
    'public.record_calculation_provenance(uuid,uuid,jsonb)',
    'public.check_calculation_provenance(uuid,uuid)',
    'public.merge_calculation_robustness_batch_trusted(uuid,uuid,text,integer,jsonb,jsonb,jsonb,jsonb)',
    'public.finalize_calculation_robustness_cohort_trusted(uuid,uuid,text,jsonb,jsonb)'
  ] loop
    if has_function_privilege('public', v_fn::regprocedure, 'EXECUTE')
       or has_function_privilege('anon', v_fn::regprocedure, 'EXECUTE')
       or has_function_privilege('authenticated', v_fn::regprocedure, 'EXECUTE')
       or not has_function_privilege('service_role', v_fn::regprocedure, 'EXECUTE') then
      raise exception '% must be executable by service_role only', v_fn;
    end if;
  end loop;
  foreach v_fn in array array[
    'private.calculation_provenance_current(uuid)',
    'private.calculation_provenance_assess(uuid)',
    'private.calculation_provenance_issue(uuid,text)',
    'private.merge_calculation_robustness_batch_for(uuid,uuid,text,integer,jsonb,jsonb,jsonb,jsonb)',
    'private.finalize_calculation_robustness_cohort_for(uuid,uuid,text,jsonb,jsonb)'
  ] loop
    if has_function_privilege('anon', v_fn::regprocedure, 'EXECUTE')
       or has_function_privilege('authenticated', v_fn::regprocedure, 'EXECUTE')
       or has_function_privilege('service_role', v_fn::regprocedure, 'EXECUTE') then
      raise exception 'a client role can execute %', v_fn;
    end if;
  end loop;
  -- Owner-callable robustness functions keep their grants.
  if not has_function_privilege('authenticated',
       'public.merge_calculation_robustness_batch(uuid,text,integer,jsonb,jsonb,jsonb,jsonb)'::regprocedure, 'EXECUTE')
     or has_function_privilege('service_role',
       'public.merge_calculation_robustness_batch(uuid,text,integer,jsonb,jsonb,jsonb,jsonb)'::regprocedure, 'EXECUTE') then
    raise exception 'owner robustness merge grants changed';
  end if;
  if has_table_privilege('anon', 'private.calculation_provenance', 'SELECT')
     or has_table_privilege('authenticated', 'private.calculation_provenance', 'SELECT')
     or has_table_privilege('authenticated', 'private.calculation_provenance', 'INSERT')
     or has_table_privilege('authenticated', 'private.calculation_provenance', 'UPDATE')
     or has_table_privilege('authenticated', 'private.calculation_provenance', 'DELETE')
     or has_table_privilege('service_role', 'private.calculation_provenance', 'SELECT') then
    raise exception 'a client role has table privileges on private.calculation_provenance';
  end if;

  -- -------------------------------------------------------------------------
  -- Accounts and sources
  -- -------------------------------------------------------------------------
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  )
  select
    '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
    email, extensions.crypt('TestNutzer-2026!', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(),
    '', '', '', ''
  from (values (v_a, 'provenance-a@example.com'), (v_b, 'provenance-b@example.com'))
    as users(id, email);

  create temporary table pv_src (
    tag text primary key, id uuid, owner uuid, snapshot jsonb, has_pv boolean
  ) on commit drop;
  insert into pv_src values
    ('ok',            gen_random_uuid(), v_a, v_snap, true),
    ('edit_input',    gen_random_uuid(), v_a, v_snap, true),
    ('edit_snap',     gen_random_uuid(), v_a, v_snap, true),
    ('edit_version',  gen_random_uuid(), v_a, v_snap, true),
    ('pv_replaced',   gen_random_uuid(), v_a, v_snap, true),
    ('pv_added',      gen_random_uuid(), v_a, v_snap, false),
    ('none',          gen_random_uuid(), v_a, v_snap, true),
    ('race',          gen_random_uuid(), v_a, v_snap, true),
    ('robust',        gen_random_uuid(), v_a,
       v_snap || jsonb_build_object('robustnessContinuation', v_cont, 'robustnessPartial', '{}'::jsonb), true),
    ('robust_owner',  gen_random_uuid(), v_a,
       v_snap || jsonb_build_object('robustnessContinuation', v_cont, 'robustnessPartial', '{}'::jsonb), true),
    ('robust_none',   gen_random_uuid(), v_a,
       v_snap || jsonb_build_object('robustnessContinuation', v_cont, 'robustnessPartial', '{}'::jsonb), true),
    ('robust_edited', gen_random_uuid(), v_a,
       v_snap || jsonb_build_object('robustnessContinuation', v_cont, 'robustnessPartial', '{}'::jsonb), true),
    ('b',             gen_random_uuid(), v_b, v_snap, true);

  insert into public.calculations (
    id, user_id, product_key, name, input, result_snapshot,
    input_schema_version, result_schema_version, battery_model_version
  )
  select id, owner, 'speicher_grenze', 'Provenienz-Test ' || tag, v_input, snapshot,
         'speicher-grenze-input/v1', 'speicher-grenze-result/v3', '1.2.0'
    from pv_src;
  insert into private.calculation_pv_weather (
    calculation_id, format_version, payload, sha256, uncompressed_bytes, compressed_bytes
  )
  select id, v_pv_format, decode(v_gzip_a, 'base64'), v_sha_a, 30,
         octet_length(decode(v_gzip_a, 'base64'))
    from pv_src where has_pv;

  select id into c_ok from pv_src where tag = 'ok';
  select id into c_edit_input from pv_src where tag = 'edit_input';
  select id into c_edit_snap from pv_src where tag = 'edit_snap';
  select id into c_edit_version from pv_src where tag = 'edit_version';
  select id into c_pv_replaced from pv_src where tag = 'pv_replaced';
  select id into c_pv_added from pv_src where tag = 'pv_added';
  select id into c_none from pv_src where tag = 'none';
  select id into c_race from pv_src where tag = 'race';
  select id into c_robust from pv_src where tag = 'robust';
  select id into c_robust_owner from pv_src where tag = 'robust_owner';
  select id into c_robust_none from pv_src where tag = 'robust_none';
  select id into c_robust_edited from pv_src where tag = 'robust_edited';
  select id into c_b from pv_src where tag = 'b';

  -- Job inputs as the Speicherwert server builds them (identity fields only).
  create temporary table pv_inputs (tag text primary key, job_input jsonb) on commit drop;
  insert into pv_inputs
  select s.tag, jsonb_build_object(
      'formatVersion', 'speicherwert-job-input/v1',
      'sourceCalculationId', s.id::text,
      'sourceReusePolicyId', 'speicherwert-source-reuse/v1',
      'scenario', jsonb_build_object(
        'sourceInput', v_input,
        'householdLoadPipeline', 'h25-dynamised',
        'latitude', 52.52, 'longitude', 13.405),
      'simulation', jsonb_build_object(
        'buildId', 'local:sql-build-1:node-test',
        'batteryModelVersion', '1.2.0',
        'zeroStorageBaselineVersion', 'zero-storage-baseline/v2',
        'operatingYears', '[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15]'::jsonb,
        'weatherYears', '[2006,2007,2008,2009,2010,2011,2012,2013,2014,2015,2016,2017,2018,2019,2020]'::jsonb,
        'capacityCurveId', 'usable-capacity-linear-100-80-70-v1',
        'capacitySampling', 'mid-year',
        'backupReserveKwh', 0,
        'chunkOperatingYears', 5,
        'nominalCapacitiesKwh', '[3,4,5]'::jsonb),
      'pv', jsonb_build_object('source', 'source-calculation', 'sha256', v_sha_a))
    from pv_src as s;
  -- Fixture tables are read while the server role is active.
  grant select on pv_src, pv_inputs to service_role;

  v_incoming_0 := jsonb_build_array(
    jsonb_build_object('houseId','H0','technicalSpeichergrenzeKwh',8,'eigenverbrauchKwh',1,'eigenverbrauchsquotePct',1,'autarkiePct',1,'netzbezugKwh',1,'einspeisungKwh',1),
    jsonb_build_object('houseId','H1','technicalSpeichergrenzeKwh',9,'eigenverbrauchKwh',1,'eigenverbrauchsquotePct',1,'autarkiePct',1,'netzbezugKwh',1,'einspeisungKwh',1),
    jsonb_build_object('houseId','H2','technicalSpeichergrenzeKwh',10,'eigenverbrauchKwh',1,'eigenverbrauchsquotePct',1,'autarkiePct',1,'netzbezugKwh',1,'einspeisungKwh',1),
    jsonb_build_object('houseId','H3','technicalSpeichergrenzeKwh',11,'eigenverbrauchKwh',1,'eigenverbrauchsquotePct',1,'autarkiePct',1,'netzbezugKwh',1,'einspeisungKwh',1)
  );

  -- -------------------------------------------------------------------------
  -- Browser session of A: cannot issue, read or check provenance.
  -- -------------------------------------------------------------------------
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  begin
    perform public.record_calculation_provenance(v_a, c_ok,
      jsonb_build_object('input', v_input, 'result_snapshot', v_snap));
    raise exception 'authenticated issued a provenance record';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.check_calculation_provenance(v_a, c_ok);
    raise exception 'authenticated read a provenance status';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from private.calculation_provenance;
    raise exception 'authenticated read the provenance table';
  exception when insufficient_privilege then null;
  end;
  execute 'reset role';

  -- -------------------------------------------------------------------------
  -- Trusted server path (service_role): issue records as SPEICHERGRENZE does.
  -- -------------------------------------------------------------------------
  execute 'set local role service_role';
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  for v_fn in select tag from pv_src where tag not in ('none', 'race', 'robust_none', 'b') loop
    v_result := public.record_calculation_provenance(
      v_a, (select id from pv_src where tag = v_fn),
      jsonb_build_object(
        'input', v_input,
        'result_snapshot', (select snapshot from pv_src where tag = v_fn),
        'input_schema_version', 'speicher-grenze-input/v1',
        'result_schema_version', 'speicher-grenze-result/v3',
        'battery_model_version', '1.2.0',
        'pv_weather_format', case when (select has_pv from pv_src where tag = v_fn) then v_pv_format end,
        'pv_weather_sha256', case when (select has_pv from pv_src where tag = v_fn) then v_sha_a end));
    if v_result ->> 'status' <> 'recorded' or v_result ->> 'issued_by' <> 'calculate' then
      raise exception 'record_calculation_provenance(%) returned %', v_fn, v_result;
    end if;
  end loop;

  -- Owner check: B's server context cannot issue or check A's calculation.
  begin
    perform public.record_calculation_provenance(v_b, c_none,
      jsonb_build_object('input', v_input, 'result_snapshot', v_snap));
    raise exception 'foreign user issued a provenance record';
  exception when others then
    if sqlerrm <> 'PVN_PROVENANCE_NOT_FOUND' then raise; end if;
  end;
  begin
    perform public.check_calculation_provenance(v_b, c_ok);
    raise exception 'foreign user checked provenance';
  exception when others then
    if sqlerrm <> 'PVN_PROVENANCE_NOT_FOUND' then raise; end if;
  end;

  -- Race: the stored row differs from what the server wrote → refused, no record.
  begin
    perform public.record_calculation_provenance(v_a, c_race, jsonb_build_object(
      'input', v_input || '{"annualConsumptionKWh":9000}',
      'result_snapshot', v_snap,
      'input_schema_version', 'speicher-grenze-input/v1',
      'result_schema_version', 'speicher-grenze-result/v3',
      'battery_model_version', '1.2.0',
      'pv_weather_format', v_pv_format, 'pv_weather_sha256', v_sha_a));
    raise exception 'provenance issued for a row the server did not write';
  exception when others then
    if sqlerrm <> 'PVN_PROVENANCE_SOURCE_CHANGED' then raise; end if;
  end;
  begin
    perform public.record_calculation_provenance(v_a, c_race, jsonb_build_object(
      'input', v_input, 'result_snapshot', v_snap,
      'input_schema_version', 'speicher-grenze-input/v1',
      'result_schema_version', 'speicher-grenze-result/v3',
      'battery_model_version', '1.2.0',
      'pv_weather_format', v_pv_format, 'pv_weather_sha256', v_sha_b));
    raise exception 'provenance issued for a PV the server did not write';
  exception when others then
    if sqlerrm <> 'PVN_PROVENANCE_PV_CHANGED' then raise; end if;
  end;
  if (public.check_calculation_provenance(v_a, c_race) ->> 'status') <> 'missing' then
    raise exception 'a refused issue left a record';
  end if;

  -- Valid source: status valid, job created.
  v_status := public.check_calculation_provenance(v_a, c_ok);
  if v_status ->> 'status' <> 'valid' or v_status -> 'mismatched' <> '[]'::jsonb then
    raise exception 'valid source reported %', v_status;
  end if;
  v_result := public.create_speicherwert_job(v_a, c_ok, (select job_input from pv_inputs where tag = 'ok'));
  if (v_result ->> 'created')::boolean is not true then
    raise exception 'valid source did not create a job: %', v_result;
  end if;

  -- Missing provenance: recalculation required, no job.
  if (public.check_calculation_provenance(v_a, c_none) ->> 'status') <> 'missing' then
    raise exception 'source without record not reported missing';
  end if;
  begin
    perform public.create_speicherwert_job(v_a, c_none, (select job_input from pv_inputs where tag = 'none'));
    raise exception 'job created without provenance';
  exception when others then
    if sqlerrm <> 'PVN_SPEICHERWERT_SOURCE_PROVENANCE_MISSING' then raise; end if;
  end;
  execute 'reset role';

  -- -------------------------------------------------------------------------
  -- Edits by A's browser session before job creation.
  -- -------------------------------------------------------------------------
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  update public.calculations set input = input || '{"annualConsumptionKWh":4100}' where id = c_edit_input;
  update public.calculations set result_snapshot = result_snapshot || '{"note":"x"}' where id = c_edit_snap;
  update public.calculations set battery_model_version = '1.1.0' where id = c_edit_version;
  perform public.store_calculation_pv_weather(c_pv_replaced, v_pv_format, v_gzip_b, v_sha_b, 39);
  perform public.store_calculation_pv_weather(c_pv_added, v_pv_format, v_gzip_a, v_sha_a, 30);
  execute 'reset role';
  if (select count(*) from public.calculations
       where (id = c_edit_input and input ->> 'annualConsumptionKWh' = '4100')
          or (id = c_edit_snap and result_snapshot ? 'note')
          or (id = c_edit_version and battery_model_version = '1.1.0')) <> 3
     or (select sha256 from private.calculation_pv_weather where calculation_id = c_pv_replaced) <> v_sha_b
     or not exists (select 1 from private.calculation_pv_weather where calculation_id = c_pv_added) then
    raise exception 'owner edits were not applied (test setup)';
  end if;

  execute 'set local role service_role';
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  for v_fn, v_status in
    select * from (values
      ('edit_input', '["input_sha256"]'::jsonb),
      ('edit_snap', '["result_snapshot_sha256"]'::jsonb),
      ('edit_version', '["battery_model_version"]'::jsonb),
      ('pv_replaced', '["pv_weather_sha256"]'::jsonb),
      ('pv_added', '["pv_weather_format","pv_weather_sha256"]'::jsonb)
    ) as t(tag, fields)
  loop
    v_result := public.check_calculation_provenance(v_a, (select id from pv_src where tag = v_fn));
    if v_result ->> 'status' <> 'mismatch' or v_result -> 'mismatched' <> v_status then
      raise exception 'edited source % reported %', v_fn, v_result;
    end if;
    begin
      perform public.create_speicherwert_job(v_a, (select id from pv_src where tag = v_fn),
        (select job_input from pv_inputs where tag = v_fn));
      raise exception 'job created for edited source %', v_fn;
    exception when others then
      if sqlerrm <> 'PVN_SPEICHERWERT_SOURCE_PROVENANCE_MISMATCH' then raise; end if;
    end;
  end loop;

  -- -------------------------------------------------------------------------
  -- Robustness continuation through the trusted path.
  -- -------------------------------------------------------------------------
  v_snapshot_sha := encode(extensions.digest(
    (select result_snapshot from public.calculations where id = c_robust)::text, 'sha256'), 'hex');
  v_result := public.merge_calculation_robustness_batch_trusted(
    v_a, c_robust, 'household', 0, v_incoming_0, v_keys_0, v_order, v_cont);
  if v_result ->> 'status' <> 'merged' or v_result ->> 'provenance' <> 'renewed' then
    raise exception 'trusted merge returned %', v_result;
  end if;
  v_status := public.check_calculation_provenance(v_a, c_robust);
  if v_status ->> 'status' <> 'valid' then
    raise exception 'valid robustness update left provenance %', v_status;
  end if;
  execute 'reset role';
  if (select result_snapshot_sha256 from private.calculation_provenance where calculation_id = c_robust)
       = v_snapshot_sha
     or (select issued_by from private.calculation_provenance where calculation_id = c_robust) <> 'robustness'
     or jsonb_array_length((select result_snapshot -> 'robustnessPartial' -> 'houses'
                              from public.calculations where id = c_robust)) <> 4 then
    raise exception 'snapshot and record were not updated together';
  end if;
  execute 'set local role service_role';
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  v_result := public.create_speicherwert_job(v_a, c_robust, (select job_input from pv_inputs where tag = 'robust'));
  if (v_result ->> 'created')::boolean is not true then
    raise exception 'job not created after a valid robustness update: %', v_result;
  end if;

  -- Failing trusted merge: nothing changes (snapshot and record).
  v_snapshot_sha := encode(extensions.digest(
    (select result_snapshot from public.calculations where id = c_robust)::text, 'sha256'), 'hex');
  begin
    perform public.merge_calculation_robustness_batch_trusted(
      v_a, c_robust, 'household', 0, v_incoming_0, '["H0"]'::jsonb, v_order, v_cont);
    raise exception 'inconsistent window was merged';
  exception when others then
    if sqlerrm not like 'PVN_ROBUSTNESS_%' then raise; end if;
  end;
  if encode(extensions.digest(
       (select result_snapshot from public.calculations where id = c_robust)::text, 'sha256'), 'hex')
       <> v_snapshot_sha
     or (public.check_calculation_provenance(v_a, c_robust) ->> 'status') <> 'valid' then
    raise exception 'a failed trusted merge changed snapshot or record';
  end if;

  -- Owner check on the trusted path.
  begin
    perform public.merge_calculation_robustness_batch_trusted(
      v_b, c_robust_owner, 'household', 0, v_incoming_0, v_keys_0, v_order, v_cont);
    raise exception 'foreign user merged through the trusted path';
  exception when others then
    if sqlerrm <> 'PVN_ROBUSTNESS_NOT_FOUND' then raise; end if;
  end;

  -- No laundering: missing stays missing, edited stays mismatching.
  v_result := public.merge_calculation_robustness_batch_trusted(
    v_a, c_robust_none, 'household', 0, v_incoming_0, v_keys_0, v_order, v_cont);
  if v_result ->> 'provenance' <> 'missing'
     or (public.check_calculation_provenance(v_a, c_robust_none) ->> 'status') <> 'missing' then
    raise exception 'trusted merge created a record for an unbound source: %', v_result;
  end if;
  execute 'reset role';
  update public.calculations set input = input || '{"pvSystemKwP":9}' where id = c_robust_edited;
  execute 'set local role service_role';
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  v_result := public.merge_calculation_robustness_batch_trusted(
    v_a, c_robust_edited, 'household', 0, v_incoming_0, v_keys_0, v_order, v_cont);
  if v_result ->> 'provenance' <> 'mismatch'
     or (public.check_calculation_provenance(v_a, c_robust_edited) ->> 'status') <> 'mismatch' then
    raise exception 'trusted merge renewed a mismatching record: %', v_result;
  end if;
  execute 'reset role';

  -- Owner-callable merge (browser session) changes the snapshot without
  -- renewing the record: the record no longer matches (fail-safe).
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  v_result := public.merge_calculation_robustness_batch(
    c_robust_owner, 'household', 0, v_incoming_0, v_keys_0, v_order, v_cont);
  if v_result ->> 'status' <> 'merged' or v_result ? 'provenance' then
    raise exception 'owner merge result changed: %', v_result;
  end if;
  execute 'reset role';
  execute 'set local role service_role';
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  v_status := public.check_calculation_provenance(v_a, c_robust_owner);
  if v_status ->> 'status' <> 'mismatch' or v_status -> 'mismatched' <> '["result_snapshot_sha256"]'::jsonb then
    raise exception 'owner merge kept provenance valid: %', v_status;
  end if;
  execute 'reset role';

  -- Cascade: deleting a calculation removes its record.
  delete from public.calculations where id = c_ok;
  if exists (select 1 from private.calculation_provenance where calculation_id = c_ok) then
    raise exception 'provenance survived calculation delete';
  end if;

  if v_before is distinct from (
       select md5(coalesce(string_agg(
                id::text || '|' || updated_at::text || '|' || md5(result_snapshot::text),
                ',' order by id), ''))
         from public.calculations
        where id not in (select id from pv_src)
     ) then
    raise exception 'existing calculations changed during the provenance check';
  end if;
  raise notice 'calculation_provenance.sql: all checks passed';
end $$;

rollback;
