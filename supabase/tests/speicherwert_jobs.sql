-- Local security and integrity check for the Speicherwert job tables (B9).
-- One transaction, always rolled back. Two accounts, A and B.
-- Gzip fixtures are real gzip bytes, not ledger documents: the database
-- checks gzip magic, size and SHA-256; content_sha256 identity is supplied
-- by the TS codec and only its format is checked here.
--
-- Trust boundary under test: authoritative writes run only as service_role
-- (the trusted server, passing the verified user id); browser credentials
-- (anon, authenticated) are denied; reads stay owner-scoped for
-- authenticated users.
--
-- Covers: privileges, server-only writes, owner checks on the server path,
-- owner-scoped reads, source compatibility (policy v1), required source PV,
-- job-input checks (incl. the simulation build id), idempotent create,
-- build pinning (other build: PVN_SPEICHERWERT_BUILD_CHANGED, also for jobs
-- without a build id), block lease (sequential windows, busy, lost lease,
-- year outside the window, expiry and takeover, release), retry/conflict on
-- header and years, incomplete finalize, finalization digest (clears the
-- lease; idempotent for any build once complete), lease fence (expired
-- lease: no write; renew without takeover; old token after takeover),
-- completed-job reuse across builds (not for changed inputs or an edited
-- source), readiness probe, pricing only after completion, cascade on
-- calculation delete, untouched foreign rows.

\set ON_ERROR_STOP on
begin;

do $$
declare
  v_a uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_missing uuid := gen_random_uuid();
  v_before text;
  v_after text;
  v_count integer;
  v_result jsonb;
  v_job uuid;
  v_job2 uuid;
  v_job_ev uuid;
  v_manifest text;
  v_fn text;
  v_gzip_a text := 'H4sIAAAAAAAAEysuSM1Mzkgt0k0vSs2rStWtTE0s0i1OLcpMLdYvMwQAjtiFMR4AAAA=';
  v_sha_a text := 'ad29b2c28ef42e43d09ffd95a321d5ca8bce9eabcf7a9736695d7aedf86797a7';
  v_gzip_b text := 'H4sIAAAAAAAAEysuSM1Mzkgt0k0vSs2rStWtTE0s0i1OLcpMLdYvM9QtSi3ISUxOTQEA7WuVACcAAAA=';
  v_sha_b text := 'ff82c8f4966cf87540fbf4411185b3a7ee0de5d3a38423ab58f6e69c7cf19379';
  v_header_sha text := encode(extensions.digest('header-1', 'sha256'), 'hex');
  v_header_sha_other text := encode(extensions.digest('header-2', 'sha256'), 'hex');
  v_build text := 'local:sql-build-1:node-test';
  v_build2 text := 'local:sql-build-2:node-test';
  v_tok uuid := gen_random_uuid();
  v_tok2 uuid := gen_random_uuid();
  v_tok3 uuid := gen_random_uuid();
  v_pricing_sha text := encode(extensions.digest('pricing-1', 'sha256'), 'hex');
  v_valid jsonb := '{"validator":"speicherwert-ledger-validation/v1","status":"passed"}';
  v_input_plain jsonb := '{"annualConsumptionKWh":4000,"pvSystemKwP":8,"ev":{"enabled":false}}';
  v_input_evfirst jsonb := '{"annualConsumptionKWh":4000,"pvSystemKwP":8,"ev":{"enabled":true,"chargingStrategy":"pv-surplus"}}';
  v_input_storage_first jsonb := '{"annualConsumptionKWh":4000,"pvSystemKwP":8,"ev":{"enabled":true,"chargingStrategy":"pv-surplus","phaseMode":"automatic"}}';
  v_snap_plain jsonb := '{"householdLoadPipeline":"h25-dynamised","ev":{"enabled":false}}';
  v_snap_evfirst jsonb := '{"householdLoadPipeline":"h25-dynamised","ev":{"enabled":true},"zero_storage_baseline_version":"zero-storage-baseline/v3","speicherGrenz":{"averageLoadWithoutStorageKwhAnnual":7200}}';
  c_ok uuid; c_nopv uuid; c_evfirst uuid; c_storage_first uuid; c_b uuid;
  i_ok jsonb; i_ok2 jsonb; i_nopv jsonb; i_evfirst jsonb; i_storage_first jsonb; i_b jsonb;
  v_sources jsonb;
  v_rec record;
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
    'public.create_speicherwert_job(uuid,uuid,jsonb)',
    'public.acquire_speicherwert_block(uuid,uuid,text,uuid,integer)',
    'public.renew_speicherwert_block(uuid,uuid,uuid,integer)',
    'public.release_speicherwert_block(uuid,uuid,uuid)',
    'public.store_speicherwert_ledger_header(uuid,uuid,text,uuid,text,text,text,text,integer)',
    'public.store_speicherwert_ledger_year(uuid,uuid,text,uuid,integer,text,text,text,text,integer,text,text)',
    'public.finalize_speicherwert_job(uuid,uuid,text,text,jsonb)',
    'public.speicherwert_server_readiness()',
    'public.store_speicherwert_pricing(uuid,uuid,text,jsonb,text,text,text,text,text,integer)'
  ] loop
    if has_function_privilege('public', v_fn::regprocedure, 'EXECUTE')
       or has_function_privilege('anon', v_fn::regprocedure, 'EXECUTE')
       or has_function_privilege('authenticated', v_fn::regprocedure, 'EXECUTE')
       or has_function_privilege('authenticator', v_fn::regprocedure, 'EXECUTE') then
      raise exception 'a browser role can execute write %', v_fn;
    end if;
    if not has_function_privilege('service_role', v_fn::regprocedure, 'EXECUTE') then
      raise exception 'service_role cannot execute write %', v_fn;
    end if;
  end loop;

  foreach v_fn in array array[
    'public.load_speicherwert_job(uuid)',
    'public.load_speicherwert_ledger(uuid)',
    'public.load_speicherwert_pricings(uuid)'
  ] loop
    if has_function_privilege('public', v_fn::regprocedure, 'EXECUTE')
       or has_function_privilege('anon', v_fn::regprocedure, 'EXECUTE')
       or has_function_privilege('service_role', v_fn::regprocedure, 'EXECUTE')
       or has_function_privilege('authenticator', v_fn::regprocedure, 'EXECUTE') then
      raise exception 'a role other than authenticated can execute read %', v_fn;
    end if;
    if not has_function_privilege('authenticated', v_fn::regprocedure, 'EXECUTE') then
      raise exception 'authenticated cannot execute read %', v_fn;
    end if;
  end loop;

  foreach v_fn in array array[
    'public.create_speicherwert_job(uuid,uuid,jsonb)',
    'public.acquire_speicherwert_block(uuid,uuid,text,uuid,integer)',
    'public.renew_speicherwert_block(uuid,uuid,uuid,integer)',
    'public.release_speicherwert_block(uuid,uuid,uuid)',
    'public.store_speicherwert_ledger_header(uuid,uuid,text,uuid,text,text,text,text,integer)',
    'public.store_speicherwert_ledger_year(uuid,uuid,text,uuid,integer,text,text,text,text,integer,text,text)',
    'public.finalize_speicherwert_job(uuid,uuid,text,text,jsonb)',
    'public.speicherwert_server_readiness()',
    'public.store_speicherwert_pricing(uuid,uuid,text,jsonb,text,text,text,text,text,integer)',
    'public.load_speicherwert_job(uuid)',
    'public.load_speicherwert_ledger(uuid)',
    'public.load_speicherwert_pricings(uuid)'
  ] loop
    if not (select prosecdef from pg_proc where oid = v_fn::regprocedure) then
      raise exception '% is not security definer', v_fn;
    end if;
    if not exists (
      select 1 from pg_proc
       where oid = v_fn::regprocedure and proconfig @> array['search_path=""']
    ) then
      raise exception '% has no empty search_path', v_fn;
    end if;
  end loop;

  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname like '%speicherwert_job_pv%'
  ) then
    raise exception 'job-fetch PV functions still exist';
  end if;
  -- The pre-B11 write signatures (no build id, no lease token) are gone.
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('store_speicherwert_ledger_header', 'store_speicherwert_ledger_year',
                         'finalize_speicherwert_job')
       and p.oid not in (
         'public.store_speicherwert_ledger_header(uuid,uuid,text,uuid,text,text,text,text,integer)'::regprocedure,
         'public.store_speicherwert_ledger_year(uuid,uuid,text,uuid,integer,text,text,text,text,integer,text,text)'::regprocedure,
         'public.finalize_speicherwert_job(uuid,uuid,text,text,jsonb)'::regprocedure)
  ) then
    raise exception 'an unpinned ledger write signature still exists';
  end if;

  foreach v_fn in array array[
    'private.speicherwert_decode_payload(text,text,integer)',
    'private.speicherwert_check_content_sha(text)',
    'private.speicherwert_assess_source(jsonb,jsonb,text,text)',
    'private.speicherwert_owned_job(uuid)',
    'private.speicherwert_require_server(uuid)',
    'private.speicherwert_server_job(uuid,uuid)',
    'private.speicherwert_ledger_manifest_sha(uuid)',
    'private.speicherwert_job_json(private.speicherwert_jobs)',
    'private.speicherwert_require_build(private.speicherwert_jobs,text)',
    'private.speicherwert_require_lease(private.speicherwert_jobs,uuid,integer)',
    'private.speicherwert_next_window(private.speicherwert_jobs)',
    'private.speicherwert_require_live_lease(private.speicherwert_jobs,uuid,integer)'
  ] loop
    if has_function_privilege('authenticated', v_fn::regprocedure, 'EXECUTE')
       or has_function_privilege('anon', v_fn::regprocedure, 'EXECUTE')
       or has_function_privilege('public', v_fn::regprocedure, 'EXECUTE')
       or has_function_privilege('service_role', v_fn::regprocedure, 'EXECUTE') then
      raise exception 'a client role can execute helper %', v_fn;
    end if;
  end loop;

  foreach v_fn in array array[
    'private.speicherwert_jobs',
    'private.speicherwert_ledger_years',
    'private.speicherwert_pricings'
  ] loop
    if has_table_privilege('public', v_fn, 'SELECT')
       or has_table_privilege('anon', v_fn, 'SELECT')
       or has_table_privilege('authenticated', v_fn, 'SELECT')
       or has_table_privilege('authenticated', v_fn, 'INSERT')
       or has_table_privilege('authenticated', v_fn, 'UPDATE')
       or has_table_privilege('authenticated', v_fn, 'DELETE')
       or has_table_privilege('service_role', v_fn, 'SELECT')
       or has_table_privilege('service_role', v_fn, 'INSERT')
       or has_table_privilege('service_role', v_fn, 'UPDATE') then
      raise exception 'a client role can reach %', v_fn;
    end if;
    if not (select relrowsecurity from pg_class where oid = v_fn::regclass) then
      raise exception 'row level security is off on %', v_fn;
    end if;
    if exists (select 1 from pg_policy where polrelid = v_fn::regclass) then
      raise exception '% has a direct policy', v_fn;
    end if;
    if exists (
      select 1 from pg_constraint
       where conrelid = v_fn::regclass and contype = 'f' and confdeltype <> 'c'
    ) then
      raise exception '% has a foreign key without ON DELETE CASCADE', v_fn;
    end if;
  end loop;

  -- -------------------------------------------------------------------------
  -- Accounts and source calculations (inserted as postgres)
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
  from (values (v_a, 'speicherwert-a@example.com'), (v_b, 'speicherwert-b@example.com'))
    as users(id, email);

  create temporary table sw_src (
    tag text primary key, id uuid, owner uuid, product text, input jsonb,
    snapshot jsonb, schema_version text, model text, has_pv boolean
  ) on commit drop;
  insert into sw_src values
    ('ok',            gen_random_uuid(), v_a, 'speicher_grenze', v_input_plain, v_snap_plain, 'speicher-grenze-result/v3', '1.3.1', true),
    ('nopv',          gen_random_uuid(), v_a, 'speicher_grenze', v_input_plain, v_snap_plain, 'speicher-grenze-result/v3', '1.3.1', false),
    ('evfirst',       gen_random_uuid(), v_a, 'speicher_grenze', v_input_evfirst, v_snap_evfirst, 'speicher-grenze-result/v3', '1.3.1', true),
    ('storage_first', gen_random_uuid(), v_a, 'speicher_grenze', v_input_storage_first,
       '{"householdLoadPipeline":"h25-dynamised","ev":{"enabled":true,"phaseMode":"automatic"}}', 'speicher-grenze-result/v3', '1.3.1', true),
    ('schema',        gen_random_uuid(), v_a, 'speicher_grenze', v_input_plain, v_snap_plain, 'speicher-grenze-result/v2', '1.3.1', true),
    ('model',         gen_random_uuid(), v_a, 'speicher_grenze', v_input_plain, v_snap_plain, 'speicher-grenze-result/v3', '1.1.0', true),
    -- Unreleased model 1.3.0 (before the 1.3.1 charging-boundary correction).
    ('model130',      gen_random_uuid(), v_a, 'speicher_grenze', v_input_plain, v_snap_plain, 'speicher-grenze-result/v3', '1.3.0', true),
    ('nomodel',       gen_random_uuid(), v_a, 'speicher_grenze', v_input_plain, v_snap_plain, 'speicher-grenze-result/v3', null, true),
    ('legacy',        gen_random_uuid(), v_a, 'speicher_grenze', v_input_evfirst,
       '{"householdLoadPipeline":"h25-dynamised","ev":{"enabled":true}}', 'speicher-grenze-result/v3', '1.3.1', true),
    -- Former EV-first rule (v2): known, but a new SPEICHERGRENZE run is needed.
    ('legacy_v2',     gen_random_uuid(), v_a, 'speicher_grenze', v_input_evfirst,
       '{"householdLoadPipeline":"h25-dynamised","ev":{"enabled":true},"zero_storage_baseline_version":"zero-storage-baseline/v2"}', 'speicher-grenze-result/v3', '1.3.1', true),
    ('marker_plain3', gen_random_uuid(), v_a, 'speicher_grenze', v_input_plain,
       '{"householdLoadPipeline":"h25-dynamised","ev":{"enabled":false},"zero_storage_baseline_version":"zero-storage-baseline/v3"}', 'speicher-grenze-result/v3', '1.3.1', true),
    ('unknown',       gen_random_uuid(), v_a, 'speicher_grenze', v_input_evfirst,
       '{"householdLoadPipeline":"h25-dynamised","ev":{"enabled":true},"zero_storage_baseline_version":"zero-storage-baseline/v9"}', 'speicher-grenze-result/v3', '1.3.1', true),
    ('marker_plain',  gen_random_uuid(), v_a, 'speicher_grenze', v_input_plain,
       '{"householdLoadPipeline":"h25-dynamised","ev":{"enabled":false},"zero_storage_baseline_version":"zero-storage-baseline/v2"}', 'speicher-grenze-result/v3', '1.3.1', true),
    ('contra',        gen_random_uuid(), v_a, 'speicher_grenze', v_input_evfirst,
       '{"householdLoadPipeline":"h25-dynamised","ev":{"enabled":false},"zero_storage_baseline_version":"zero-storage-baseline/v2"}', 'speicher-grenze-result/v3', '1.3.1', true),
    ('null_marker',   gen_random_uuid(), v_a, 'speicher_grenze', v_input_evfirst,
       '{"householdLoadPipeline":"h25-dynamised","ev":{"enabled":true},"zero_storage_baseline_version":null}', 'speicher-grenze-result/v3', '1.3.1', true),
    -- v3 needs a finite load above 0 kWh for the case without storage.
    ('v3_no_result',  gen_random_uuid(), v_a, 'speicher_grenze', v_input_evfirst,
       '{"householdLoadPipeline":"h25-dynamised","ev":{"enabled":true},"zero_storage_baseline_version":"zero-storage-baseline/v3"}', 'speicher-grenze-result/v3', '1.3.1', true),
    ('v3_no_load',    gen_random_uuid(), v_a, 'speicher_grenze', v_input_evfirst,
       '{"householdLoadPipeline":"h25-dynamised","ev":{"enabled":true},"zero_storage_baseline_version":"zero-storage-baseline/v3","speicherGrenz":{}}', 'speicher-grenze-result/v3', '1.3.1', true),
    ('v3_null',       gen_random_uuid(), v_a, 'speicher_grenze', v_input_evfirst,
       '{"householdLoadPipeline":"h25-dynamised","ev":{"enabled":true},"zero_storage_baseline_version":"zero-storage-baseline/v3","speicherGrenz":{"averageLoadWithoutStorageKwhAnnual":null}}', 'speicher-grenze-result/v3', '1.3.1', true),
    ('v3_text',       gen_random_uuid(), v_a, 'speicher_grenze', v_input_evfirst,
       '{"householdLoadPipeline":"h25-dynamised","ev":{"enabled":true},"zero_storage_baseline_version":"zero-storage-baseline/v3","speicherGrenz":{"averageLoadWithoutStorageKwhAnnual":"7200"}}', 'speicher-grenze-result/v3', '1.3.1', true),
    ('v3_zero',       gen_random_uuid(), v_a, 'speicher_grenze', v_input_evfirst,
       '{"householdLoadPipeline":"h25-dynamised","ev":{"enabled":true},"zero_storage_baseline_version":"zero-storage-baseline/v3","speicherGrenz":{"averageLoadWithoutStorageKwhAnnual":0}}', 'speicher-grenze-result/v3', '1.3.1', true),
    ('v3_negative',   gen_random_uuid(), v_a, 'speicher_grenze', v_input_evfirst,
       '{"householdLoadPipeline":"h25-dynamised","ev":{"enabled":true},"zero_storage_baseline_version":"zero-storage-baseline/v3","speicherGrenz":{"averageLoadWithoutStorageKwhAnnual":-7200}}', 'speicher-grenze-result/v3', '1.3.1', true),
    ('v3_overflow',   gen_random_uuid(), v_a, 'speicher_grenze', v_input_evfirst,
       '{"householdLoadPipeline":"h25-dynamised","ev":{"enabled":true},"zero_storage_baseline_version":"zero-storage-baseline/v3","speicherGrenz":{"averageLoadWithoutStorageKwhAnnual":1e400}}', 'speicher-grenze-result/v3', '1.3.1', true),
    ('product',       gen_random_uuid(), v_a, 'other_product', v_input_plain, v_snap_plain, 'speicher-grenze-result/v3', '1.3.1', true),
    ('b',             gen_random_uuid(), v_b, 'speicher_grenze', v_input_plain, v_snap_plain, 'speicher-grenze-result/v3', '1.3.1', true);

  insert into public.calculations (
    id, user_id, product_key, name, input, result_snapshot,
    input_schema_version, result_schema_version, battery_model_version
  )
  select id, owner, product, 'Speicherwert-Test ' || tag, input, snapshot,
         'speicher-grenze-input/v1', schema_version, model
    from sw_src;

  insert into private.calculation_pv_weather (
    calculation_id, format_version, payload, sha256, uncompressed_bytes, compressed_bytes
  )
  select id, 'speicher-grenze-pv-weather/v1', decode(v_gzip_a, 'base64'), v_sha_a, 32,
         octet_length(decode(v_gzip_a, 'base64'))
    from sw_src where has_pv;

  -- Every source carries a valid provenance record, as the SPEICHERGRENZE
  -- server issues it (provenance itself: supabase/tests/calculation_provenance.sql).
  perform private.calculation_provenance_issue(id, 'calculate') from sw_src;

  select id into c_ok from sw_src where tag = 'ok';
  select id into c_nopv from sw_src where tag = 'nopv';
  select id into c_evfirst from sw_src where tag = 'evfirst';
  select id into c_storage_first from sw_src where tag = 'storage_first';
  select id into c_b from sw_src where tag = 'b';

  create temporary table sw_inputs (tag text primary key, job_input jsonb) on commit drop;
  insert into sw_inputs
  select s.tag, jsonb_build_object(
      'formatVersion', 'speicherwert-job-input/v1',
      'sourceCalculationId', s.id::text,
      'sourceReusePolicyId', 'speicherwert-source-reuse/v1',
      'scenario', jsonb_build_object(
        'sourceInput', s.input,
        'householdLoadPipeline', s.snapshot -> 'householdLoadPipeline',
        'latitude', 52.52, 'longitude', 13.405),
      'simulation', jsonb_build_object(
        'buildId', v_build,
        'batteryModelVersion', '1.3.1',
        'zeroStorageBaselineVersion', case
           when s.input -> 'ev' ->> 'chargingStrategy' = 'pv-surplus'
            and not (s.input -> 'ev') ? 'phaseMode'
           then 'zero-storage-baseline/v3' else 'zero-storage-baseline/v2' end,
        'operatingYears', '[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15]'::jsonb,
        'weatherYears', '[2006,2007,2008,2009,2010,2011,2012,2013,2014,2015,2016,2017,2018,2019,2020]'::jsonb,
        'capacityCurveId', 'usable-capacity-linear-100-80-70-v1',
        'capacitySampling', 'mid-year',
        'backupReserveKwh', 0,
        'chunkOperatingYears', 5,
        'nominalCapacitiesKwh', '[3,4,5]'::jsonb),
      'pv', jsonb_build_object('source', 'source-calculation', 'sha256', v_sha_a))
    from sw_src as s;

  select job_input into i_ok from sw_inputs where tag = 'ok';
  select job_input into i_nopv from sw_inputs where tag = 'nopv';
  select job_input into i_evfirst from sw_inputs where tag = 'evfirst';
  select job_input into i_storage_first from sw_inputs where tag = 'storage_first';
  select job_input into i_b from sw_inputs where tag = 'b';
  i_ok2 := jsonb_set(i_ok, '{simulation,nominalCapacitiesKwh}', '[3,4,5,6]');
  select jsonb_agg(jsonb_build_object('tag', s.tag, 'id', s.id, 'job_input', i.job_input,
                                      'expected', x.expected))
    into v_sources
    from (values
      ('schema', 'PVN_SPEICHERWERT_SOURCE_SCHEMA'),
      ('model', 'PVN_SPEICHERWERT_SOURCE_BATTERY_MODEL'),
      ('model130', 'PVN_SPEICHERWERT_SOURCE_BATTERY_MODEL'),
      ('nomodel', 'PVN_SPEICHERWERT_SOURCE_INVALID'),
      ('legacy', 'PVN_SPEICHERWERT_SOURCE_LEGACY_BASELINE'),
      ('legacy_v2', 'PVN_SPEICHERWERT_SOURCE_LEGACY_BASELINE'),
      ('marker_plain3', 'PVN_SPEICHERWERT_SOURCE_INVALID'),
      ('unknown', 'PVN_SPEICHERWERT_SOURCE_INVALID'),
      ('marker_plain', 'PVN_SPEICHERWERT_SOURCE_INVALID'),
      ('contra', 'PVN_SPEICHERWERT_SOURCE_INVALID'),
      ('null_marker', 'PVN_SPEICHERWERT_SOURCE_INVALID'),
      ('v3_no_result', 'PVN_SPEICHERWERT_SOURCE_INVALID'),
      ('v3_no_load', 'PVN_SPEICHERWERT_SOURCE_INVALID'),
      ('v3_null', 'PVN_SPEICHERWERT_SOURCE_INVALID'),
      ('v3_text', 'PVN_SPEICHERWERT_SOURCE_INVALID'),
      ('v3_zero', 'PVN_SPEICHERWERT_SOURCE_INVALID'),
      ('v3_negative', 'PVN_SPEICHERWERT_SOURCE_INVALID'),
      ('v3_overflow', 'PVN_SPEICHERWERT_SOURCE_INVALID'),
      ('product', 'PVN_SPEICHERWERT_SOURCE_INVALID')
    ) as x(tag, expected)
    join sw_src as s on s.tag = x.tag
    join sw_inputs as i on i.tag = x.tag;
  if jsonb_array_length(v_sources) <> 19 then
    raise exception 'source fixtures incomplete';
  end if;

  -- -------------------------------------------------------------------------
  -- Trusted server (service_role JWT), acting for the verified user A.
  -- -------------------------------------------------------------------------
  execute 'set local role service_role';
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  v_result := public.create_speicherwert_job(v_a, c_ok, i_ok);
  v_job := (v_result ->> 'job_id')::uuid;
  if v_result ->> 'status' <> 'pending' or (v_result ->> 'created')::boolean is not true
     or v_result ->> 'pv_source' <> 'source-calculation' or v_result ->> 'pv_sha256' <> v_sha_a
     or (v_result ->> 'source_ev_first')::boolean
     or v_result -> 'source_zero_storage_baseline_version' <> 'null'::jsonb
     or v_result ->> 'zero_storage_baseline_version' <> 'zero-storage-baseline/v2'
     or v_result ->> 'battery_model_version' <> '1.3.1'
     or v_result -> 'source_input' <> v_input_plain
     or v_result ->> 'source_household_load_pipeline' <> 'h25-dynamised'
     or v_result ->> 'simulation_build_id' <> v_build
     or v_result -> 'block_lease_operating_years' <> 'null'::jsonb
     or v_result ? 'block_lease_token'
     or v_result ->> 'job_input_sha256' <> encode(extensions.digest(i_ok::text, 'sha256'), 'hex') then
    raise exception 'unexpected create result: %', v_result;
  end if;

  v_result := public.create_speicherwert_job(v_a, c_ok, i_ok);
  if (v_result ->> 'job_id')::uuid <> v_job or (v_result ->> 'created')::boolean then
    raise exception 'identical create did not return the same job: %', v_result;
  end if;
  v_result := public.create_speicherwert_job(v_a, c_ok, i_ok2);
  v_job2 := (v_result ->> 'job_id')::uuid;
  if v_job2 = v_job or not (v_result ->> 'created')::boolean then
    raise exception 'a different job input reused the job';
  end if;
  -- Another build on the same source: another job (build id is part of the identity).
  v_result := public.create_speicherwert_job(v_a, c_ok,
    jsonb_set(i_ok, '{simulation,buildId}', to_jsonb(v_build2)));
  if (v_result ->> 'job_id')::uuid = v_job or not (v_result ->> 'created')::boolean
     or v_result ->> 'simulation_build_id' <> v_build2 then
    raise exception 'another build reused the job: %', v_result;
  end if;
  v_result := public.create_speicherwert_job(v_a, c_ok,
    jsonb_set(i_ok, '{simulation,buildId}', to_jsonb(v_build2)));
  if (v_result ->> 'created')::boolean then
    raise exception 'restart on the same build did not resume its job';
  end if;

  v_result := public.create_speicherwert_job(v_a, c_evfirst, i_evfirst);
  v_job_ev := (v_result ->> 'job_id')::uuid;
  if not (v_result ->> 'source_ev_first')::boolean
     or v_result ->> 'source_zero_storage_baseline_version' <> 'zero-storage-baseline/v3'
     or v_result ->> 'zero_storage_baseline_version' <> 'zero-storage-baseline/v3' then
    raise exception 'EV-first v3 source not recorded: %', v_result;
  end if;
  v_result := public.create_speicherwert_job(v_a, c_storage_first, i_storage_first);
  if (v_result ->> 'source_ev_first')::boolean then
    raise exception 'storage-first source classified as EV-first';
  end if;

  for v_rec in
    select * from (values
      ('source without stored PV', v_a, c_nopv, i_nopv, 'PVN_SPEICHERWERT_SOURCE_PV_MISSING'),
      ('job-fetch requested', v_a, c_ok, jsonb_set(i_ok, '{pv}', '{"source":"job-fetch"}'), 'PVN_SPEICHERWERT_PV_SOURCE'),
      ('wrong source PV sha', v_a, c_ok, jsonb_set(i_ok, '{pv,sha256}', to_jsonb(v_sha_b)), 'PVN_SPEICHERWERT_PV_SOURCE'),
      ('source input changed', v_a, c_ok, jsonb_set(i_ok, '{scenario,sourceInput,annualConsumptionKWh}', '4001'), 'PVN_SPEICHERWERT_SOURCE_CHANGED'),
      ('pipeline changed', v_a, c_ok, jsonb_set(i_ok, '{scenario,householdLoadPipeline}', '"h25-undynamised"'), 'PVN_SPEICHERWERT_SOURCE_CHANGED'),
      ('wrong job format', v_a, c_ok, jsonb_set(i_ok, '{formatVersion}', '"speicherwert-job-input/v0"'), 'PVN_SPEICHERWERT_JOB_INPUT'),
      ('foreign source id in input', v_a, c_ok, jsonb_set(i_ok, '{sourceCalculationId}', to_jsonb(c_nopv::text)), 'PVN_SPEICHERWERT_JOB_INPUT'),
      ('operating years 1-10', v_a, c_ok, jsonb_set(i_ok, '{simulation,operatingYears}', '[1,2,3,4,5,6,7,8,9,10]'), 'PVN_SPEICHERWERT_JOB_INPUT'),
      ('weather years shifted', v_a, c_ok, jsonb_set(i_ok, '{simulation,weatherYears}', '[2007,2008,2009,2010,2011,2012,2013,2014,2015,2016,2017,2018,2019,2020,2021]'), 'PVN_SPEICHERWERT_JOB_INPUT'),
      ('capacities not ascending', v_a, c_ok, jsonb_set(i_ok, '{simulation,nominalCapacitiesKwh}', '[3,5,4]'), 'PVN_SPEICHERWERT_JOB_INPUT'),
      ('capacity zero', v_a, c_ok, jsonb_set(i_ok, '{simulation,nominalCapacitiesKwh}', '[0,3]'), 'PVN_SPEICHERWERT_JOB_INPUT'),
      ('capacity string', v_a, c_ok, jsonb_set(i_ok, '{simulation,nominalCapacitiesKwh}', '["3",4]'), 'PVN_SPEICHERWERT_JOB_INPUT'),
      ('battery model in input differs', v_a, c_ok, jsonb_set(i_ok, '{simulation,batteryModelVersion}', '"1.4.0"'), 'PVN_SPEICHERWERT_JOB_INPUT'),
      ('legacy baseline requested', v_a, c_ok, jsonb_set(i_ok, '{simulation,zeroStorageBaselineVersion}', '"zero-storage-baseline/v1"'), 'PVN_SPEICHERWERT_JOB_INPUT'),
      ('v3 baseline requested without EV-first', v_a, c_ok, jsonb_set(i_ok, '{simulation,zeroStorageBaselineVersion}', '"zero-storage-baseline/v3"'), 'PVN_SPEICHERWERT_JOB_INPUT'),
      ('v2 baseline requested for EV-first', v_a, c_evfirst, jsonb_set(i_evfirst, '{simulation,zeroStorageBaselineVersion}', '"zero-storage-baseline/v2"'), 'PVN_SPEICHERWERT_JOB_INPUT'),
      ('negative reserve', v_a, c_ok, jsonb_set(i_ok, '{simulation,backupReserveKwh}', '-1'), 'PVN_SPEICHERWERT_JOB_INPUT'),
      ('chunk 0', v_a, c_ok, jsonb_set(i_ok, '{simulation,chunkOperatingYears}', '0'), 'PVN_SPEICHERWERT_JOB_INPUT'),
      ('build id missing', v_a, c_ok, i_ok #- '{simulation,buildId}', 'PVN_SPEICHERWERT_JOB_INPUT'),
      ('build id not a string', v_a, c_ok, jsonb_set(i_ok, '{simulation,buildId}', '7'), 'PVN_SPEICHERWERT_JOB_INPUT'),
      ('build id malformed', v_a, c_ok, jsonb_set(i_ok, '{simulation,buildId}', '"has space"'), 'PVN_SPEICHERWERT_JOB_INPUT')
    ) as t(label, usr, calc, job_input, expected)
  loop
    begin
      perform public.create_speicherwert_job(v_rec.usr, v_rec.calc, v_rec.job_input);
      raise exception 'accepted: %', v_rec.label;
    exception
      when invalid_parameter_value then
        if sqlerrm not like '%' || v_rec.expected || '%' then
          raise exception '% → unexpected refusal: %', v_rec.label, sqlerrm;
        end if;
    end;
  end loop;

  for v_rec in
    select e.value ->> 'tag' as tag, (e.value ->> 'id')::uuid as id,
           e.value -> 'job_input' as job_input, e.value ->> 'expected' as expected
      from jsonb_array_elements(v_sources) as e
  loop
    begin
      perform public.create_speicherwert_job(v_a, v_rec.id, v_rec.job_input);
      raise exception 'incompatible source accepted: %', v_rec.tag;
    exception
      when invalid_parameter_value then
        if sqlerrm not like '%' || v_rec.expected || '%' then
          raise exception 'source % → unexpected refusal: %', v_rec.tag, sqlerrm;
        end if;
    end;
  end loop;

  -- Server path: the verified user must own the source / job.
  for v_rec in
    select * from (values
      ('create for A on B''s source', 'create', v_a, c_b, 'PVN_SPEICHERWERT_NOT_FOUND'),
      ('create for B on A''s source', 'create', v_b, c_ok, 'PVN_SPEICHERWERT_NOT_FOUND'),
      ('create without user', 'create', null::uuid, c_ok, 'PVN_SPEICHERWERT_UNAUTHENTICATED'),
      ('header for B on A''s job', 'header', v_b, null::uuid, 'PVN_SPEICHERWERT_NOT_FOUND'),
      ('header without user', 'header', null::uuid, null::uuid, 'PVN_SPEICHERWERT_UNAUTHENTICATED'),
      ('year for B on A''s job', 'year', v_b, null::uuid, 'PVN_SPEICHERWERT_NOT_FOUND'),
      ('finalize for B on A''s job', 'finalize', v_b, null::uuid, 'PVN_SPEICHERWERT_NOT_FOUND'),
      ('acquire for B on A''s job', 'acquire', v_b, null::uuid, 'PVN_SPEICHERWERT_NOT_FOUND'),
      ('acquire without user', 'acquire', null::uuid, null::uuid, 'PVN_SPEICHERWERT_UNAUTHENTICATED'),
      ('release for B on A''s job', 'release', v_b, null::uuid, 'PVN_SPEICHERWERT_NOT_FOUND'),
      ('pricing for B on A''s job', 'pricing', v_b, null::uuid, 'PVN_SPEICHERWERT_NOT_FOUND'),
      ('header on missing job', 'missing', v_a, null::uuid, 'PVN_SPEICHERWERT_NOT_FOUND')
    ) as t(label, op, usr, calc, expected)
  loop
    begin
      case v_rec.op
        when 'create' then perform public.create_speicherwert_job(v_rec.usr, v_rec.calc,
          case when v_rec.calc = c_b then i_b else i_ok end);
        when 'header' then perform public.store_speicherwert_ledger_header(v_rec.usr, v_job, v_build, v_tok,
          'speicherwert-ledger-header/v1', v_gzip_a, v_sha_a, v_header_sha, 32);
        when 'year' then perform public.store_speicherwert_ledger_year(v_rec.usr, v_job, v_build, v_tok, 1,
          'speicherwert-ledger-year/v1', v_gzip_a, v_sha_a, v_header_sha, 32, v_header_sha, v_sha_a);
        when 'finalize' then perform public.finalize_speicherwert_job(v_rec.usr, v_job, v_build, v_header_sha, v_valid);
        when 'acquire' then perform public.acquire_speicherwert_block(v_rec.usr, v_job, v_build, v_tok, 60);
        when 'release' then perform public.release_speicherwert_block(v_rec.usr, v_job, v_tok);
        when 'pricing' then perform public.store_speicherwert_pricing(v_rec.usr, v_job,
          'speicherwert-economics/v1', '{"growth":0.02}', v_header_sha, 'speicherwert-pricing-result/v1',
          v_gzip_a, v_sha_a, v_pricing_sha, 32);
        when 'missing' then perform public.store_speicherwert_ledger_header(v_rec.usr, v_missing, v_build, v_tok,
          'speicherwert-ledger-header/v1', v_gzip_a, v_sha_a, v_header_sha, 32);
      end case;
      raise exception 'server path accepted: %', v_rec.label;
    exception
      when insufficient_privilege then
        if sqlerrm not like '%' || v_rec.expected || '%' then
          raise exception '% → unexpected refusal: %', v_rec.label, sqlerrm;
        end if;
    end;
  end loop;

  -- Block lease: writes need it; the first window is years 1-5.
  begin
    perform public.store_speicherwert_ledger_header(v_a, v_job, v_build, v_tok,
      'speicherwert-ledger-header/v1', v_gzip_a, v_sha_a, v_header_sha, 32);
    raise exception 'header stored without a lease';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_SPEICHERWERT_LEASE_LOST%' then
        raise exception 'unexpected no-lease refusal: %', sqlerrm;
      end if;
  end;
  for v_rec in
    select * from (values
      ('lease 0 s', v_build, v_tok, 0, 'PVN_SPEICHERWERT_LEASE'),
      ('lease 901 s', v_build, v_tok, 901, 'PVN_SPEICHERWERT_LEASE'),
      ('no token', v_build, null::uuid, 60, 'PVN_SPEICHERWERT_LEASE'),
      ('other build', v_build2, v_tok, 60, 'PVN_SPEICHERWERT_BUILD_CHANGED'),
      ('no build', null::text, v_tok, 60, 'PVN_SPEICHERWERT_BUILD_CHANGED')
    ) as t(label, build, tok, secs, expected)
  loop
    begin
      perform public.acquire_speicherwert_block(v_a, v_job, v_rec.build, v_rec.tok, v_rec.secs);
      raise exception 'acquire accepted: %', v_rec.label;
    exception
      when invalid_parameter_value then
        if sqlerrm not like '%' || v_rec.expected || '%' then
          raise exception 'acquire % → unexpected refusal: %', v_rec.label, sqlerrm;
        end if;
    end;
  end loop;
  v_result := public.acquire_speicherwert_block(v_a, v_job, v_build, v_tok, 60);
  if v_result <> '{"status":"acquired","operating_years":[1,2,3,4,5],"taken_over":false}'::jsonb then
    raise exception 'unexpected first lease: %', v_result;
  end if;
  v_result := public.acquire_speicherwert_block(v_a, v_job, v_build, v_tok2, 60);
  if v_result ->> 'status' <> 'busy' or v_result -> 'operating_years' <> '[1,2,3,4,5]'::jsonb
     or (v_result ->> 'lease_expires_in_seconds')::integer not between 1 and 60 then
    raise exception 'second lease not refused as busy: %', v_result;
  end if;
  -- Re-acquiring with the own token renews the same window.
  v_result := public.acquire_speicherwert_block(v_a, v_job, v_build, v_tok, 60);
  if v_result ->> 'status' <> 'acquired' or v_result -> 'operating_years' <> '[1,2,3,4,5]'::jsonb then
    raise exception 'own lease not renewed: %', v_result;
  end if;
  for v_rec in
    select * from (values
      ('other build', v_build2, v_tok, 'PVN_SPEICHERWERT_BUILD_CHANGED'),
      ('other token', v_build, v_tok2, 'PVN_SPEICHERWERT_LEASE_LOST'),
      ('no token', v_build, null::uuid, 'PVN_SPEICHERWERT_LEASE_LOST')
    ) as t(label, build, tok, expected)
  loop
    begin
      perform public.store_speicherwert_ledger_header(v_a, v_job, v_rec.build, v_rec.tok,
        'speicherwert-ledger-header/v1', v_gzip_a, v_sha_a, v_header_sha, 32);
      raise exception 'header accepted: %', v_rec.label;
    exception
      when invalid_parameter_value then
        if sqlerrm not like '%' || v_rec.expected || '%' then
          raise exception 'header % → unexpected refusal: %', v_rec.label, sqlerrm;
        end if;
    end;
  end loop;

  begin
    perform public.store_speicherwert_ledger_year(v_a, v_job, v_build, v_tok, 1, 'speicherwert-ledger-year/v1',
      v_gzip_a, v_sha_a, encode(extensions.digest('year-1', 'sha256'), 'hex'), 32,
      v_header_sha, v_sha_a);
    raise exception 'year stored before header';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_SPEICHERWERT_HEADER_MISSING%' then
        raise exception 'unexpected year refusal: %', sqlerrm;
      end if;
  end;

  -- Header: set-once.
  v_result := public.store_speicherwert_ledger_header(v_a, v_job, v_build, v_tok, 'speicherwert-ledger-header/v1',
    v_gzip_a, v_sha_a, v_header_sha, 32);
  if v_result ->> 'status' <> 'stored' then
    raise exception 'header not stored: %', v_result;
  end if;
  v_result := public.store_speicherwert_ledger_header(v_a, v_job, v_build, v_tok, 'speicherwert-ledger-header/v1',
    v_gzip_b, v_sha_b, v_header_sha, 41);
  if v_result ->> 'status' <> 'unchanged' then
    raise exception 'header retry not a no-op: %', v_result;
  end if;
  begin
    perform public.store_speicherwert_ledger_header(v_a, v_job, v_build, v_tok, 'speicherwert-ledger-header/v1',
      v_gzip_a, v_sha_a, v_header_sha_other, 32);
    raise exception 'header replaced';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_SPEICHERWERT_CONFLICT%' then
        raise exception 'unexpected header conflict refusal: %', sqlerrm;
      end if;
  end;

  for v_rec in
    select * from (values
      ('wrong header', 1, v_header_sha_other, v_sha_a, v_gzip_a, v_sha_a, 'PVN_SPEICHERWERT_HEADER_MISMATCH'),
      ('wrong pv', 1, v_header_sha, v_sha_b, v_gzip_a, v_sha_a, 'PVN_SPEICHERWERT_PV_MISMATCH'),
      ('year 0', 0, v_header_sha, v_sha_a, v_gzip_a, v_sha_a, 'PVN_SPEICHERWERT_YEAR'),
      ('year 16', 16, v_header_sha, v_sha_a, v_gzip_a, v_sha_a, 'PVN_SPEICHERWERT_YEAR'),
      ('year 6 outside the leased window', 6, v_header_sha, v_sha_a, v_gzip_a, v_sha_a, 'PVN_SPEICHERWERT_LEASE_YEAR'),
      ('bad gzip sha', 1, v_header_sha, v_sha_a, v_gzip_a, v_sha_b, 'PVN_SPEICHERWERT_CHECKSUM'),
      ('oversize', 1, v_header_sha, v_sha_a, repeat('AAAA', 333334), v_sha_a, 'PVN_SPEICHERWERT_SIZE'),
      ('not gzip', 1, v_header_sha, v_sha_a, 'bm90Z3ppcCE=',
        encode(extensions.digest(decode('bm90Z3ppcCE=', 'base64'), 'sha256'), 'hex'), 'PVN_SPEICHERWERT_GZIP')
    ) as t(label, yr, header_sha, pv_sha, payload, payload_sha, expected)
  loop
    begin
      perform public.store_speicherwert_ledger_year(v_a, v_job, v_build, v_tok, v_rec.yr, 'speicherwert-ledger-year/v1',
        v_rec.payload, v_rec.payload_sha, encode(extensions.digest('year-1', 'sha256'), 'hex'), 32,
        v_rec.header_sha, v_rec.pv_sha);
      raise exception 'year accepted: %', v_rec.label;
    exception
      when invalid_parameter_value then
        if sqlerrm not like '%' || v_rec.expected || '%' then
          raise exception 'year % → unexpected refusal: %', v_rec.label, sqlerrm;
        end if;
    end;
  end loop;

  for i in 1..5 loop
    v_result := public.store_speicherwert_ledger_year(v_a, v_job, v_build, v_tok, i, 'speicherwert-ledger-year/v1',
      v_gzip_a, v_sha_a, encode(extensions.digest('year-' || i, 'sha256'), 'hex'), 32,
      v_header_sha, v_sha_a);
    if v_result ->> 'status' <> 'stored' then
      raise exception 'year % not stored: %', i, v_result;
    end if;
  end loop;
  v_result := public.store_speicherwert_ledger_year(v_a, v_job, v_build, v_tok, 3, 'speicherwert-ledger-year/v1',
    v_gzip_b, v_sha_b, encode(extensions.digest('year-3', 'sha256'), 'hex'), 41,
    v_header_sha, v_sha_a);
  if v_result ->> 'status' <> 'unchanged' then
    raise exception 'year retry not a no-op: %', v_result;
  end if;
  begin
    perform public.store_speicherwert_ledger_year(v_a, v_job, v_build, v_tok, 3, 'speicherwert-ledger-year/v1',
      v_gzip_a, v_sha_a, encode(extensions.digest('year-3-other', 'sha256'), 'hex'), 32,
      v_header_sha, v_sha_a);
    raise exception 'year 3 replaced';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_SPEICHERWERT_CONFLICT%' then
        raise exception 'unexpected year conflict refusal: %', sqlerrm;
      end if;
  end;

  -- Sequential windows: 6-10 only after 1-5, then 11-15.
  v_result := public.acquire_speicherwert_block(v_a, v_job, v_build, v_tok, 60);
  if v_result -> 'operating_years' <> '[6,7,8,9,10]'::jsonb then
    raise exception 'second window not 6-10: %', v_result;
  end if;
  for i in 6..10 loop
    perform public.store_speicherwert_ledger_year(v_a, v_job, v_build, v_tok, i, 'speicherwert-ledger-year/v1',
      v_gzip_a, v_sha_a, encode(extensions.digest('year-' || i, 'sha256'), 'hex'), 32,
      v_header_sha, v_sha_a);
  end loop;
  begin
    -- A retry of a stored year outside the current window is not accepted either.
    perform public.store_speicherwert_ledger_year(v_a, v_job, v_build, v_tok, 3, 'speicherwert-ledger-year/v1',
      v_gzip_a, v_sha_a, encode(extensions.digest('year-3', 'sha256'), 'hex'), 32,
      v_header_sha, v_sha_a);
    raise exception 'year 3 written under the 6-10 lease';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_SPEICHERWERT_LEASE_YEAR%' then
        raise exception 'unexpected window refusal: %', sqlerrm;
      end if;
  end;
  v_result := public.acquire_speicherwert_block(v_a, v_job, v_build, v_tok, 60);
  if v_result -> 'operating_years' <> '[11,12,13,14,15]'::jsonb then
    raise exception 'third window not 11-15: %', v_result;
  end if;
  for i in 11..14 loop
    perform public.store_speicherwert_ledger_year(v_a, v_job, v_build, v_tok, i, 'speicherwert-ledger-year/v1',
      v_gzip_a, v_sha_a, encode(extensions.digest('year-' || i, 'sha256'), 'hex'), 32,
      v_header_sha, v_sha_a);
  end loop;

  select encode(extensions.digest(
    'speicherwert-ledger-manifest/v1' || E'\n' || 'header:' || v_header_sha || E'\n'
      || string_agg('year:' || n || ':' || encode(extensions.digest('year-' || n, 'sha256'), 'hex'),
                    E'\n' order by n), 'sha256'), 'hex')
    into v_manifest
    from generate_series(1, 15) as n;
  begin
    perform public.finalize_speicherwert_job(v_a, v_job, v_build, v_manifest, v_valid);
    raise exception 'incomplete job finalized';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_SPEICHERWERT_INCOMPLETE%' then
        raise exception 'unexpected incomplete refusal: %', sqlerrm;
      end if;
  end;
  begin
    perform public.store_speicherwert_pricing(v_a, v_job, 'speicherwert-economics/v1',
      '{"growth":0.02}', v_manifest, 'speicherwert-pricing-result/v1',
      v_gzip_a, v_sha_a, v_pricing_sha, 32);
    raise exception 'pending job priced';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_SPEICHERWERT_NOT_COMPLETE%' then
        raise exception 'unexpected pending pricing refusal: %', sqlerrm;
      end if;
  end;

  v_result := public.store_speicherwert_ledger_year(v_a, v_job, v_build, v_tok, 15, 'speicherwert-ledger-year/v1',
    v_gzip_a, v_sha_a, encode(extensions.digest('year-15', 'sha256'), 'hex'), 32,
    v_header_sha, v_sha_a);

  -- All years present but pending: another build may not finalize.
  begin
    perform public.finalize_speicherwert_job(v_a, v_job, v_build2, v_manifest, v_valid);
    raise exception 'another build finalized a pending job';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_SPEICHERWERT_BUILD_CHANGED%' then
        raise exception 'unexpected cross-build finalize refusal: %', sqlerrm;
      end if;
  end;

  begin
    perform public.finalize_speicherwert_job(v_a, v_job, v_build, v_header_sha, v_valid);
    raise exception 'wrong ledger digest accepted';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_SPEICHERWERT_LEDGER_MISMATCH%' then
        raise exception 'unexpected digest refusal: %', sqlerrm;
      end if;
  end;
  begin
    perform public.finalize_speicherwert_job(v_a, v_job, v_build, v_manifest,
      '{"validator":"speicherwert-ledger-validation/v1","status":"failed"}');
    raise exception 'failed validation accepted';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_SPEICHERWERT_VALIDATION%' then
        raise exception 'unexpected validation refusal: %', sqlerrm;
      end if;
  end;
  v_result := public.finalize_speicherwert_job(v_a, v_job, v_build, v_manifest, v_valid);
  if v_result ->> 'status' <> 'complete' or not (v_result ->> 'finalized')::boolean
     or v_result ->> 'ledger_sha256' <> v_manifest
     or v_result -> 'completed_at' = 'null'::jsonb
     or v_result -> 'block_lease_operating_years' <> 'null'::jsonb then
    raise exception 'finalize failed: %', v_result;
  end if;
  execute 'reset role';
  if (select block_lease_token from private.speicherwert_jobs where id = v_job) is not null then
    raise exception 'finalize left the block lease';
  end if;
  execute 'set local role service_role';
  -- Complete: idempotent for any build; leases are no longer handed out.
  v_result := public.finalize_speicherwert_job(v_a, v_job, v_build2, v_manifest, v_valid);
  if (v_result ->> 'finalized')::boolean then
    raise exception 'second finalize was not idempotent';
  end if;
  v_result := public.acquire_speicherwert_block(v_a, v_job, v_build2, v_tok2, 60);
  if v_result <> '{"status":"complete"}'::jsonb then
    raise exception 'complete job handed out a lease: %', v_result;
  end if;
  begin
    perform public.renew_speicherwert_block(v_a, v_job, v_tok, 60);
    raise exception 'lease renewed on a complete job';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_SPEICHERWERT_JOB_COMPLETE%' then
        raise exception 'unexpected renew refusal: %', sqlerrm;
      end if;
  end;
  begin
    perform public.finalize_speicherwert_job(v_a, v_job, v_build, v_header_sha, v_valid);
    raise exception 'complete job accepted another digest';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_SPEICHERWERT_LEDGER_MISMATCH%' then
        raise exception 'unexpected re-finalize refusal: %', sqlerrm;
      end if;
  end;
  begin
    perform public.store_speicherwert_ledger_year(v_a, v_job, v_build, v_tok, 7, 'speicherwert-ledger-year/v1',
      v_gzip_a, v_sha_a, encode(extensions.digest('year-7-late', 'sha256'), 'hex'), 32,
      v_header_sha, v_sha_a);
    raise exception 'completed ledger year replaced';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_SPEICHERWERT_JOB_COMPLETE%' then
        raise exception 'unexpected late write refusal: %', sqlerrm;
      end if;
  end;

  begin
    perform public.store_speicherwert_pricing(v_a, v_job, 'speicherwert-economics/v1',
      '{"growth":0.02}', v_header_sha, 'speicherwert-pricing-result/v1',
      v_gzip_a, v_sha_a, v_pricing_sha, 32);
    raise exception 'pricing with foreign ledger digest accepted';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_SPEICHERWERT_LEDGER_MISMATCH%' then
        raise exception 'unexpected pricing digest refusal: %', sqlerrm;
      end if;
  end;
  v_result := public.store_speicherwert_pricing(v_a, v_job, 'speicherwert-economics/v1',
    '{"growth":0.02}', v_manifest, 'speicherwert-pricing-result/v1',
    v_gzip_a, v_sha_a, v_pricing_sha, 32);
  if v_result ->> 'status' <> 'stored' then
    raise exception 'pricing not stored: %', v_result;
  end if;
  v_result := public.store_speicherwert_pricing(v_a, v_job, 'speicherwert-economics/v1',
    '{"growth":0.02}', v_manifest, 'speicherwert-pricing-result/v1',
    v_gzip_b, v_sha_b, v_pricing_sha, 41);
  if v_result ->> 'status' <> 'unchanged' then
    raise exception 'pricing retry not a no-op: %', v_result;
  end if;
  begin
    perform public.store_speicherwert_pricing(v_a, v_job, 'speicherwert-economics/v1',
      '{"growth":0.02}', v_manifest, 'speicherwert-pricing-result/v1',
      v_gzip_a, v_sha_a, v_header_sha, 32);
    raise exception 'pricing with same assumptions but other content accepted';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_SPEICHERWERT_CONFLICT%' then
        raise exception 'unexpected pricing conflict refusal: %', sqlerrm;
      end if;
  end;
  v_result := public.store_speicherwert_pricing(v_a, v_job, 'speicherwert-economics/v1',
    '{"growth":0.03}', v_manifest, 'speicherwert-pricing-result/v1',
    v_gzip_a, v_sha_a, v_header_sha, 32);
  if v_result ->> 'status' <> 'stored' then
    raise exception 'repricing did not add a row';
  end if;

  -- Completed EV-first jobs: new prices only on the current baseline rule (v3).
  -- The completed job is turned into an EV-first one for this block only; the
  -- final exception undoes it.
  begin
    execute 'reset role';
    update private.speicherwert_jobs
       set source_ev_first = true,
           source_zero_storage_baseline_version = 'zero-storage-baseline/v2',
           zero_storage_baseline_version = 'zero-storage-baseline/v2'
     where id = v_job;
    execute 'set local role service_role';
    begin
      perform public.store_speicherwert_pricing(v_a, v_job, 'speicherwert-economics/v1',
        '{"growth":0.04}', v_manifest, 'speicherwert-pricing-result/v1',
        v_gzip_a, v_sha_a, v_header_sha, 32);
      raise exception 'older EV-first evaluation priced again';
    exception
      when invalid_parameter_value then
        if sqlerrm not like '%PVN_SPEICHERWERT_SOURCE_LEGACY_BASELINE%' then
          raise exception 'unexpected older baseline pricing refusal: %', sqlerrm;
        end if;
    end;
    -- The stored pricing remains: an identical request is still a no-op.
    v_result := public.store_speicherwert_pricing(v_a, v_job, 'speicherwert-economics/v1',
      '{"growth":0.03}', v_manifest, 'speicherwert-pricing-result/v1',
      v_gzip_a, v_sha_a, v_header_sha, 32);
    if v_result ->> 'status' <> 'unchanged' then
      raise exception 'stored pricing of an older evaluation not kept: %', v_result;
    end if;
    execute 'reset role';
    if (select count(*) from private.speicherwert_pricings where job_id = v_job) <> 2 then
      raise exception 'stored pricings of an older evaluation changed';
    end if;
    update private.speicherwert_jobs
       set source_zero_storage_baseline_version = 'zero-storage-baseline/v3',
           zero_storage_baseline_version = 'zero-storage-baseline/v3'
     where id = v_job;
    execute 'set local role service_role';
    v_result := public.store_speicherwert_pricing(v_a, v_job, 'speicherwert-economics/v1',
      '{"growth":0.04}', v_manifest, 'speicherwert-pricing-result/v1',
      v_gzip_a, v_sha_a, v_header_sha, 32);
    if v_result ->> 'status' <> 'stored' then
      raise exception 'current EV-first evaluation could not be priced: %', v_result;
    end if;
    raise exception 'undo EV-first pricing check' using errcode = 'P0099';
  exception
    when sqlstate 'P0099' then null;
  end;

  -- Readiness probe (service_role).
  if public.speicherwert_server_readiness() ->> 'schema' <> 'speicherwert-server/3' then
    raise exception 'readiness probe reports another schema';
  end if;
  -- The probe reports the battery model the source policy accepts; it must
  -- match the application (BATTERY_MODEL_VERSION) and the policy literal.
  if public.speicherwert_server_readiness() ->> 'sourceBatteryModelVersion' <> '1.3.1' then
    raise exception 'readiness probe reports another source battery model';
  end if;
  if not (public.speicherwert_server_readiness() -> 'migrations') ?& array['20261226120000', '20270101120000'] then
    raise exception 'readiness probe does not list the battery model 1.3.1 migration';
  end if;

  -- Completed reuse: any build gets the completed job for identical inputs.
  foreach v_fn in array array[v_build2, 'local:sql-build-3:node-test'] loop
    v_result := public.create_speicherwert_job(v_a, c_ok, jsonb_set(i_ok, '{simulation,buildId}', to_jsonb(v_fn)));
    if (v_result ->> 'job_id')::uuid <> v_job or not (v_result ->> 'reused_completed')::boolean
       or (v_result ->> 'created')::boolean or v_result ->> 'status' <> 'complete' then
      raise exception 'completed job not reused for build %: %', v_fn, v_result;
    end if;
  end loop;
  -- Changed inputs or model parameters: no reuse.
  for v_rec in
    select * from (values
      ('capacities', jsonb_set(i_ok2, '{simulation,buildId}', to_jsonb('local:sql-build-3:node-test'::text))),
      ('battery spec', jsonb_set(jsonb_set(i_ok, '{simulation,buildId}', to_jsonb('local:sql-build-3:node-test'::text)),
                                 '{simulation,batterySpec}', '{"auxiliaryPowerW":10}')),
      ('curve', jsonb_set(jsonb_set(i_ok, '{simulation,buildId}', to_jsonb('local:sql-build-3:node-test'::text)),
                          '{simulation,capacityCurveId}', '"other-curve"')),
      ('block size', jsonb_set(jsonb_set(i_ok, '{simulation,buildId}', to_jsonb('local:sql-build-3:node-test'::text)),
                               '{simulation,chunkOperatingYears}', '3'))
    ) as t(label, job_input)
  loop
    v_result := public.create_speicherwert_job(v_a, c_ok, v_rec.job_input);
    if (v_result ->> 'reused_completed')::boolean or (v_result ->> 'job_id')::uuid = v_job
       or v_result ->> 'status' <> 'pending' then
      raise exception 'completed job reused despite changed %: %', v_rec.label, v_result;
    end if;
  end loop;

  -- Lease expiry (interrupted request): a 1 s lease blocks others until it
  -- expires; then another request takes over and the old token is refused.
  v_result := public.acquire_speicherwert_block(v_a, v_job2, v_build, v_tok, 1);
  if v_result ->> 'status' <> 'acquired' then
    raise exception 'short lease not acquired: %', v_result;
  end if;
  if public.acquire_speicherwert_block(v_a, v_job2, v_build, v_tok2, 60) ->> 'status' <> 'busy' then
    raise exception 'active short lease not respected';
  end if;
  perform pg_sleep(1.2);
  v_result := public.acquire_speicherwert_block(v_a, v_job2, v_build, v_tok3, 60);
  if v_result ->> 'status' <> 'acquired' or not (v_result ->> 'taken_over')::boolean
     or v_result -> 'operating_years' <> '[1,2,3,4,5]'::jsonb then
    raise exception 'expired lease not taken over: %', v_result;
  end if;
  begin
    perform public.store_speicherwert_ledger_header(v_a, v_job2, v_build, v_tok,
      'speicherwert-ledger-header/v1', v_gzip_a, v_sha_a, v_header_sha, 32);
    raise exception 'old token wrote after takeover';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_SPEICHERWERT_LEASE_LOST%' then
        raise exception 'unexpected old-token write refusal: %', sqlerrm;
      end if;
  end;
  begin
    perform public.renew_speicherwert_block(v_a, v_job2, v_tok, 60);
    raise exception 'old token renewed a taken-over lease';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_SPEICHERWERT_LEASE_LOST%' then
        raise exception 'unexpected renew refusal: %', sqlerrm;
      end if;
  end;
  if (public.release_speicherwert_block(v_a, v_job2, v_tok) ->> 'released')::boolean then
    raise exception 'old token released a taken-over lease';
  end if;
  -- Fence: the current holder cannot write once its lease has expired, even
  -- without takeover; renew re-validates it while the token is unchanged.
  perform public.renew_speicherwert_block(v_a, v_job2, v_tok3, 1);
  perform pg_sleep(1.2);
  begin
    perform public.store_speicherwert_ledger_header(v_a, v_job2, v_build, v_tok3,
      'speicherwert-ledger-header/v1', v_gzip_a, v_sha_a, v_header_sha, 32);
    raise exception 'expired lease holder wrote';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_SPEICHERWERT_LEASE_EXPIRED%' then
        raise exception 'unexpected expired-write refusal: %', sqlerrm;
      end if;
  end;
  if (public.renew_speicherwert_block(v_a, v_job2, v_tok3, 30) ->> 'status') <> 'renewed'
     or not (public.release_speicherwert_block(v_a, v_job2, v_tok3) ->> 'released')::boolean then
    raise exception 'lease holder could not renew and release';
  end if;
  execute 'reset role';
  if (select block_lease_token from private.speicherwert_jobs where id = v_job2) is not null then
    raise exception 'release left the lease';
  end if;
  execute 'set local role service_role';

  -- service_role has no read path (reads are owner-scoped).
  begin
    perform public.load_speicherwert_job(v_job);
    raise exception 'service_role executed a read';
  exception
    when insufficient_privilege then null;
  end;

  -- -------------------------------------------------------------------------
  -- Browser session of the owner A: reads allowed, every write denied.
  -- -------------------------------------------------------------------------
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_a, 'role', 'authenticated')::text, true);

  if (public.load_speicherwert_job(v_job) ->> 'status') <> 'complete'
     or jsonb_array_length(public.load_speicherwert_job(v_job) -> 'ledger_years') <> 15 then
    raise exception 'owner read of the job failed';
  end if;
  select count(*) into v_count from public.load_speicherwert_ledger(v_job);
  if v_count <> 16 then raise exception 'owner ledger read returned % rows', v_count; end if;
  if (select part from public.load_speicherwert_ledger(v_job) limit 1) <> 'header' then
    raise exception 'ledger load does not start with the header';
  end if;
  select count(*) into v_count from public.load_speicherwert_pricings(v_job);
  if v_count <> 2 then raise exception 'owner pricing read returned % rows', v_count; end if;

  for v_rec in
    select * from (values ('create'), ('acquire'), ('header'), ('year'), ('finalize'), ('pricing')) as t(op)
  loop
    begin
      case v_rec.op
        when 'create' then perform public.create_speicherwert_job(v_a, c_ok, i_ok2);
        when 'acquire' then perform public.acquire_speicherwert_block(v_a, v_job2, v_build, v_tok, 60);
        when 'header' then perform public.store_speicherwert_ledger_header(v_a, v_job2, v_build, v_tok,
          'speicherwert-ledger-header/v1', v_gzip_a, v_sha_a, v_header_sha, 32);
        when 'year' then perform public.store_speicherwert_ledger_year(v_a, v_job2, v_build, v_tok, 1,
          'speicherwert-ledger-year/v1', v_gzip_a, v_sha_a, v_header_sha, 32, v_header_sha, v_sha_a);
        when 'finalize' then perform public.finalize_speicherwert_job(v_a, v_job2, v_build, v_manifest, v_valid);
        when 'pricing' then perform public.store_speicherwert_pricing(v_a, v_job,
          'speicherwert-economics/v1', '{"growth":0.01}', v_manifest, 'speicherwert-pricing-result/v1',
          v_gzip_a, v_sha_a, v_pricing_sha, 32);
      end case;
      raise exception 'browser session of the owner executed %', v_rec.op;
    exception
      when insufficient_privilege then
        if sqlerrm not like '%permission denied%' then
          raise exception 'browser % → unexpected refusal: %', v_rec.op, sqlerrm;
        end if;
    end;
  end loop;

  -- Account B: owner-scoped reads show nothing of A.
  perform set_config('request.jwt.claim.sub', v_b::text, true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_b, 'role', 'authenticated')::text, true);
  select count(*) into v_count from public.load_speicherwert_ledger(v_job);
  if v_count <> 0 then raise exception 'B can read A''s ledger'; end if;
  select count(*) into v_count from public.load_speicherwert_pricings(v_job);
  if v_count <> 0 then raise exception 'B can read A''s pricings'; end if;
  begin
    perform public.load_speicherwert_job(v_job);
    raise exception 'B loaded A''s job';
  exception
    when insufficient_privilege then
      if sqlerrm not like '%PVN_SPEICHERWERT_NOT_FOUND%' then
        raise exception 'unexpected foreign read refusal: %', sqlerrm;
      end if;
  end;

  -- Signed-out session with the authenticated role claim.
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  begin
    perform public.load_speicherwert_job(v_job);
    raise exception 'anonymous session loaded a job';
  exception
    when insufficient_privilege then
      if sqlerrm not like '%PVN_SPEICHERWERT_UNAUTHENTICATED%' then
        raise exception 'unexpected anonymous refusal: %', sqlerrm;
      end if;
  end;

  execute 'set local role anon';
  begin
    perform public.create_speicherwert_job(v_a, c_ok, i_ok);
    raise exception 'anon executed create_speicherwert_job';
  exception
    when insufficient_privilege then null;
  end;
  begin
    perform public.load_speicherwert_job(v_job);
    raise exception 'anon executed load_speicherwert_job';
  exception
    when insufficient_privilege then null;
  end;
  execute 'reset role';

  -- Defence in depth: a role with EXECUTE but a browser JWT is still refused.
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  begin
    perform public.store_speicherwert_ledger_header(v_a, v_job2, v_build, v_tok, 'speicherwert-ledger-header/v1',
      v_gzip_a, v_sha_a, v_header_sha, 32);
    raise exception 'write accepted with a browser JWT';
  exception
    when insufficient_privilege then
      if sqlerrm not like '%PVN_SPEICHERWERT_SERVER_ONLY%' then
        raise exception 'unexpected server-only refusal: %', sqlerrm;
      end if;
  end;

  -- A pending job without a build id (created before build pinning) can never be continued.
  update private.speicherwert_jobs set simulation_build_id = null where id = v_job_ev;
  execute 'set local role service_role';
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  begin
    perform public.acquire_speicherwert_block(v_a, v_job_ev, v_build, v_tok, 60);
    raise exception 'job without build id leased';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_SPEICHERWERT_BUILD_CHANGED%' then
        raise exception 'unexpected legacy-job refusal: %', sqlerrm;
      end if;
  end;
  execute 'reset role';

  -- Refused calls changed nothing.
  if (select count(*) from private.speicherwert_ledger_years where job_id = v_job) <> 15
     or (select status from private.speicherwert_jobs where id = v_job) <> 'complete'
     or (select count(*) from private.speicherwert_pricings where job_id = v_job) <> 2
     or (select header_payload from private.speicherwert_jobs where id = v_job2) is not null
     or (select header_payload from private.speicherwert_jobs where id = v_job_ev) is not null
     or exists (select 1 from private.speicherwert_ledger_years where job_id = v_job_ev)
     or exists (select 1 from private.speicherwert_ledger_years where job_id = v_job2)
     or exists (select 1 from private.speicherwert_jobs where user_id = v_b)
     or exists (select 1 from private.speicherwert_jobs where source_calculation_id = c_nopv) then
    raise exception 'a refused call changed stored rows';
  end if;

  -- Source mutation after creation does not change the frozen copy.
  update public.calculations set input = input || '{"annualConsumptionKWh":5000}' where id = c_ok;
  if (select source_input from private.speicherwert_jobs where id = v_job) <> v_input_plain then
    raise exception 'frozen source input changed with the source row';
  end if;
  -- An edited source is no longer verified: no completed reuse.
  execute 'set local role service_role';
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  begin
    perform public.create_speicherwert_job(v_a, c_ok, jsonb_set(i_ok, '{simulation,buildId}', to_jsonb(v_build2)));
    raise exception 'completed job reused for an edited source';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_SPEICHERWERT_SOURCE_PROVENANCE_MISMATCH%' then
        raise exception 'unexpected edited-source refusal: %', sqlerrm;
      end if;
  end;
  execute 'reset role';

  -- Cascade: deleting the source removes job, ledger and pricing.
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  delete from public.calculations where id = c_ok;
  execute 'reset role';
  if exists (select 1 from private.speicherwert_jobs where id in (v_job, v_job2))
     or exists (select 1 from private.speicherwert_ledger_years where job_id = v_job)
     or exists (select 1 from private.speicherwert_pricings where job_id = v_job) then
    raise exception 'ON DELETE CASCADE left Speicherwert rows behind';
  end if;
  if not exists (select 1 from private.speicherwert_jobs where id = v_job_ev) then
    raise exception 'deleting one source removed another job';
  end if;

  select md5(coalesce(string_agg(
           id::text || '|' || updated_at::text || '|' || md5(result_snapshot::text),
           ',' order by id), ''))
    into v_after
    from public.calculations
   where user_id not in (v_a, v_b);
  if v_before is distinct from v_after then
    raise exception 'existing calculations changed during the Speicherwert check';
  end if;
  raise notice 'speicherwert_jobs.sql: all checks passed';
end $$;

rollback;
