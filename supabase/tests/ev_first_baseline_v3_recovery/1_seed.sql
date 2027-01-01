-- Upgrade and recovery check for 20270101120000 (zero-storage baseline v3), part 1 of 3.
-- Opens one transaction; 3_after_migration.sql ends it with ROLLBACK, so the
-- local database is unchanged. Commands: supabase/README.md.
--
-- Seeds one user with three completed, priced evaluations: PV only, EV-first
-- v2 and (only when the database already accepts it) EV-first v3.
\set ON_ERROR_STOP on
begin;

create temporary table rec_src (tag text primary key, id uuid, marker text, ev_first boolean) on commit drop;
create temporary table rec_user (id uuid) on commit drop;

do $$
declare
  v_a uuid := gen_random_uuid();
  v_gzip bytea := decode('H4sIAAAAAAAAEysuSM1Mzkgt0k0vSs2rStWtTE0s0i1OLcpMLdYvMwQAjtiFMR4AAAA=', 'base64');
  v_sha text := 'ad29b2c28ef42e43d09ffd95a321d5ca8bce9eabcf7a9736695d7aedf86797a7';
  v_hex text := repeat('ab', 32);
  v_plain jsonb := '{"annualConsumptionKWh":4000,"pvSystemKwP":8,"ev":{"enabled":false}}';
  v_ev jsonb := '{"annualConsumptionKWh":4000,"pvSystemKwP":8,"ev":{"enabled":true,"chargingStrategy":"pv-surplus"}}';
begin
  insert into rec_user values (v_a);
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', v_a, 'authenticated', 'authenticated',
    'baseline-v3-recovery@example.com', extensions.crypt('TestNutzer-2026!', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''
  );

  insert into rec_src values
    ('plain', gen_random_uuid(), null, false),
    ('v2', gen_random_uuid(), 'zero-storage-baseline/v2', true);
  if (select pg_get_constraintdef(oid) like '%zero-storage-baseline/v3%' from pg_constraint
       where conname = 'speicherwert_jobs_source_baseline') then
    insert into rec_src values ('v3', gen_random_uuid(), 'zero-storage-baseline/v3', true);
  end if;

  insert into public.calculations (
    id, user_id, product_key, name, input, result_snapshot,
    input_schema_version, result_schema_version, battery_model_version
  )
  select id, v_a, 'speicher_grenze', 'Baseline v3 recovery', case when ev_first then v_ev else v_plain end,
         jsonb_build_object('householdLoadPipeline', 'h25-dynamised', 'ev', jsonb_build_object('enabled', ev_first))
           || case when marker is null then '{}'::jsonb
                   else jsonb_build_object('zero_storage_baseline_version', marker) end
           || case when marker = 'zero-storage-baseline/v3'
                   then '{"speicherGrenz":{"averageLoadWithoutStorageKwhAnnual":7200}}'::jsonb else '{}'::jsonb end,
         'speicher-grenze-input/v1', 'speicher-grenze-result/v3', '1.3.1'
    from rec_src;
  insert into private.calculation_pv_weather (
    calculation_id, format_version, payload, sha256, uncompressed_bytes, compressed_bytes
  ) select id, 'speicher-grenze-pv-weather/v1', v_gzip, v_sha, 30, octet_length(v_gzip) from rec_src;
  perform private.calculation_provenance_issue(id, 'calculate') from rec_src;

  insert into private.speicherwert_jobs (
    id, user_id, source_calculation_id, status, job_input, job_input_sha256, job_reuse_sha256,
    source_reuse_policy_id, source_result_schema_version, source_battery_model_version,
    source_zero_storage_baseline_version, source_ev_first, source_input, source_household_load_pipeline,
    source_snapshot_sha256, battery_model_version, zero_storage_baseline_version, capacity_curve_id,
    capacity_sampling, backup_reserve_kwh, nominal_capacities_kwh, operating_years, weather_years,
    chunk_operating_years, pv_sha256, header_format_version, header_payload, header_sha256,
    header_content_sha256, header_uncompressed_bytes, ledger_sha256, validation, completed_at, created_at
  )
  select gen_random_uuid(), v_a, id, 'complete', jsonb_build_object('tag', tag), md5(tag) || md5(tag), v_hex,
         'speicherwert-source-reuse/v1', 'speicher-grenze-result/v3', '1.3.1', marker, ev_first,
         case when ev_first then v_ev else v_plain end, 'h25-dynamised', v_hex, '1.3.1',
         coalesce(marker, 'zero-storage-baseline/v2'), 'linear-100-80-70/v1', 'fixed', 0, '{3}',
         array[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15],
         array[2006,2007,2008,2009,2010,2011,2012,2013,2014,2015,2016,2017,2018,2019,2020], 5, v_sha,
         'speicherwert-ledger-header/v1', v_gzip, v_hex, v_hex, 30, v_hex, '{}'::jsonb, now(), now()
    from rec_src;
  insert into private.speicherwert_pricings (
    id, job_id, economics_version, assumptions, assumptions_sha256, ledger_sha256, format_version,
    payload, sha256, content_sha256, uncompressed_bytes, compressed_bytes, created_at
  )
  select gen_random_uuid(), j.id, 'speicherwert-economics/v1', '{"growth":0.02}'::jsonb, repeat('cd', 32),
         v_hex, 'speicherwert-pricing-result/v1', v_gzip, v_hex, v_hex, 30, octet_length(v_gzip), now()
    from private.speicherwert_jobs as j where j.user_id = v_a;
end $$;

-- Fingerprint of every stored row, including rows of other users.
create function pg_temp.rec_rows() returns table (kind text, id uuid, hash text) language sql as $$
  select 'calculation', c.id, md5(c::text) from public.calculations as c
  union all select 'job', j.id, md5(j::text) from private.speicherwert_jobs as j
  union all select 'pricing', p.id, md5(p::text) from private.speicherwert_pricings as p
$$;
create temporary table rec_before on commit drop as select * from pg_temp.rec_rows();

create function pg_temp.rec_assert_unchanged(p_step text) returns void language plpgsql as $$
begin
  if exists ((select * from rec_before except select * from pg_temp.rec_rows())
             union all (select * from pg_temp.rec_rows() except select * from rec_before)) then
    raise exception '%: stored rows changed', p_step;
  end if;
  if exists (select 1 from pg_constraint
              where conname in ('speicherwert_jobs_source_baseline', 'speicherwert_jobs_baseline_version')
                and not convalidated) then
    raise exception '%: a baseline constraint is not valid', p_step;
  end if;
end $$;

-- Verdict per source as the trusted server sees it, and the evaluations their owner can read.
create function pg_temp.rec_verdicts() returns jsonb language plpgsql as $$
declare
  v_user uuid := (select id from rec_user);
  v_ids uuid[] := array(select id from rec_src);
  v_result jsonb;
begin
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  v_result := public.check_speicherwert_eligibility(v_user, v_ids);
  return (select jsonb_object_agg(s.tag, coalesce(e ->> 'reason', e ->> 'status'))
            from jsonb_array_elements(v_result) as e join rec_src as s on s.id::text = e ->> 'calculation_id');
end $$;
create function pg_temp.rec_readable() returns integer language plpgsql as $$
declare
  v_user uuid := (select id from rec_user);
  v_job uuid;
  v_count integer := 0;
begin
  perform set_config('request.jwt.claim.sub', v_user::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  for v_job in select j.id from private.speicherwert_jobs as j where j.user_id = v_user loop
    if public.load_speicherwert_job(v_job) is not null
       and (select count(*) from public.load_speicherwert_pricings(v_job)) = 1 then
      v_count := v_count + 1;
    end if;
  end loop;
  perform set_config('request.jwt.claim.sub', '', true);
  return v_count;
end $$;
