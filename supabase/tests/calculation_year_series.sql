-- Local security check for private.calculation_year_series.
-- One transaction, always rolled back. Two accounts, A and B.
-- The gzip fixtures are real gzipSync bytes of short format markers.

\set ON_ERROR_STOP on
begin;

do $$
declare
  v_a uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_legacy uuid;
  v_owned uuid;
  v_missing uuid := gen_random_uuid();
  v_result jsonb;
  v_count integer;
  v_sha text;
  v_payload text;
  v_bytes integer;
  v_snapshot jsonb;
  v_before text;
  v_after text;
  v_gzip_a text := 'H4sIAAAAAAAAEysuSM1Mzkgt0k0vSs2rStWtTE0s0i1OLcpMLdYvMwQAjtiFMR4AAAA=';
  v_sha_a text := 'ad29b2c28ef42e43d09ffd95a321d5ca8bce9eabcf7a9736695d7aedf86797a7';
  v_gzip_b text := 'H4sIAAAAAAAAEysuSM1Mzkgt0k0vSs2rStWtTE0s0i1OLcpMLdYvM9QtSi3ISUxOTQEA7WuVACcAAAA=';
  v_sha_b text := 'ff82c8f4966cf87540fbf4411185b3a7ee0de5d3a38423ab58f6e69c7cf19379';
  v_store regprocedure := 'public.store_calculation_year_series(uuid,text,integer,text,text,integer)'::regprocedure;
  v_load regprocedure := 'public.load_calculation_year_series(uuid)'::regprocedure;
begin
  select md5(coalesce(string_agg(
           id::text || '|' || updated_at::text || '|' || md5(result_snapshot::text),
           ',' order by id), ''))
    into v_before
    from public.calculations;

  if has_function_privilege('public', v_store, 'EXECUTE')
     or has_function_privilege('anon', v_store, 'EXECUTE')
     or has_function_privilege('service_role', v_store, 'EXECUTE')
     or has_function_privilege('authenticator', v_store, 'EXECUTE')
     or has_function_privilege('public', v_load, 'EXECUTE')
     or has_function_privilege('anon', v_load, 'EXECUTE')
     or has_function_privilege('service_role', v_load, 'EXECUTE')
     or has_function_privilege('authenticator', v_load, 'EXECUTE') then
    raise exception 'a client role can execute a year-series function';
  end if;

  if not has_function_privilege('authenticated', v_store, 'EXECUTE')
     or not has_function_privilege('authenticated', v_load, 'EXECUTE') then
    raise exception 'authenticated cannot execute the year-series functions';
  end if;

  if exists (
    select 1
      from aclexplode((select proacl from pg_proc where oid = v_store)) as acl
     where acl.grantee = 0
        or acl.grantee in (
          'anon'::regrole,
          'service_role'::regrole,
          'authenticator'::regrole
        )
  ) then
    raise exception 'store function keeps an unexpected execute grant';
  end if;

  if has_table_privilege('public', 'private.calculation_year_series', 'SELECT')
     or has_table_privilege('anon', 'private.calculation_year_series', 'INSERT')
     or has_table_privilege('authenticated', 'private.calculation_year_series', 'SELECT')
     or has_table_privilege('authenticated', 'private.calculation_year_series', 'INSERT')
     or has_table_privilege('authenticated', 'private.calculation_year_series', 'UPDATE')
     or has_table_privilege('authenticated', 'private.calculation_year_series', 'DELETE')
     or has_table_privilege('service_role', 'private.calculation_year_series', 'SELECT') then
    raise exception 'a client role can reach private.calculation_year_series';
  end if;

  if not (
    select c.relrowsecurity
      from pg_class c
     where c.oid = 'private.calculation_year_series'::regclass
  ) then
    raise exception 'row level security is off';
  end if;

  select count(*) into v_count
    from pg_policy
   where polrelid = 'private.calculation_year_series'::regclass;
  if v_count <> 0 then
    raise exception 'the private table has a direct policy';
  end if;

  if (
    select confdeltype
      from pg_constraint
     where conrelid = 'private.calculation_year_series'::regclass
       and contype = 'f'
  ) <> 'c' then
    raise exception 'year series is not removed with the calculation';
  end if;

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
  from (
    values
      (v_a, 'year-series-a@example.com'),
      (v_b, 'year-series-b@example.com')
  ) as users(id, email);

  insert into auth.identities (
    id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at
  )
  select gen_random_uuid(), id, id::text, 'email',
         jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true),
         now(), now(), now()
  from (
    values
      (v_a, 'year-series-a@example.com'),
      (v_b, 'year-series-b@example.com')
  ) as users(id, email);

  insert into public.calculations (
    user_id, product_key, name, input, result_snapshot,
    input_schema_version, result_schema_version
  )
  values (
    v_a, 'speicher_grenze', 'Bestand ohne Jahresreihe',
    '{}'::jsonb, '{"legacy":true}'::jsonb,
    'speicher-grenze-input/v1', 'speicher-grenze-result/v2'
  )
  returning id, result_snapshot into v_legacy, v_snapshot;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', v_a, 'role', 'authenticated')::text,
    true
  );

  v_result := public.record_completed_calculation(
    'year-series-a',
    'Jahresreihe A',
    jsonb_build_object(
      'product_key', 'speicher_grenze',
      'name', 'Jahresreihe A',
      'input', '{}'::jsonb,
      'result_snapshot', jsonb_build_object('ok', true),
      'input_schema_version', 'speicher-grenze-input/v1',
      'result_schema_version', 'speicher-grenze-result/v2'
    )
  );
  v_owned := (v_result->>'calculation_id')::uuid;
  if v_owned is null then
    raise exception 'account A did not receive a calculation id: %', v_result;
  end if;

  v_result := public.store_calculation_year_series(
    v_owned,
    'speicher-grenze-year-series/v1',
    2006,
    v_gzip_a,
    v_sha_a,
    32
  );
  if v_result->>'sha256' <> v_sha_a or (v_result->>'compressed_bytes')::integer <> 50 then
    raise exception 'store did not confirm the gzip bytes: %', v_result;
  end if;

  select payload_base64, sha256, compressed_bytes
    into v_payload, v_sha, v_bytes
    from public.load_calculation_year_series(v_owned);
  if v_payload is distinct from v_gzip_a or v_sha is distinct from v_sha_a or v_bytes <> 50 then
    raise exception 'owner load did not return the stored gzip';
  end if;

  v_result := public.store_calculation_year_series(
    v_owned,
    'speicher-grenze-year-series/v1',
    2006,
    v_gzip_b,
    v_sha_b,
    41
  );
  select count(*) into v_count from public.load_calculation_year_series(v_owned);
  select sha256 into v_sha from public.load_calculation_year_series(v_owned);
  if v_count <> 1 or v_sha <> v_sha_b or v_result->>'sha256' <> v_sha_b then
    raise exception 'owner upsert did not replace the single row';
  end if;

  v_result := public.store_calculation_year_series(
    v_owned,
    'speicher-grenze-year-series/v1',
    2006,
    v_gzip_a,
    v_sha_a,
    32
  );

  begin
    perform public.store_calculation_year_series(
      v_owned,
      'speicher-grenze-year-series/v1',
      2006,
      v_gzip_a,
      v_sha_b,
      32
    );
    raise exception 'wrong checksum was accepted';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_YEAR_SERIES_CHECKSUM%' then
        raise exception 'unexpected checksum refusal: %', sqlerrm;
      end if;
  end;

  begin
    perform public.store_calculation_year_series(
      v_owned,
      'other-format',
      2006,
      v_gzip_a,
      v_sha_a,
      32
    );
    raise exception 'foreign format was accepted';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_YEAR_SERIES_FORMAT%' then
        raise exception 'unexpected format refusal: %', sqlerrm;
      end if;
  end;

  begin
    perform public.store_calculation_year_series(
      v_owned,
      'speicher-grenze-year-series/v1',
      2006,
      repeat('AAAA', 1666667),
      v_sha_a,
      32
    );
    raise exception 'payload above 5000000 bytes was accepted';
  exception
    when invalid_parameter_value then
      if sqlerrm not like '%PVN_YEAR_SERIES_SIZE%' then
        raise exception 'unexpected size refusal: %', sqlerrm;
      end if;
  end;

  select count(*) into v_count from public.load_calculation_year_series(v_legacy);
  if v_count <> 0 then
    raise exception 'a calculation without a year series returned a row';
  end if;

  perform set_config('request.jwt.claim.sub', v_b::text, true);
  perform set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', v_b, 'role', 'authenticated')::text,
    true
  );

  select count(*) into v_count from public.load_calculation_year_series(v_owned);
  if v_count <> 0 then
    raise exception 'account B can read the year series of A';
  end if;

  select count(*) into v_count from public.load_calculation_year_series(v_missing);
  if v_count <> 0 then
    raise exception 'a missing calculation returned a row';
  end if;

  begin
    perform public.store_calculation_year_series(
      v_owned,
      'speicher-grenze-year-series/v1',
      2006,
      v_gzip_b,
      v_sha_b,
      41
    );
    raise exception 'account B overwrote the year series of A';
  exception
    when insufficient_privilege then
      if sqlerrm not like '%PVN_YEAR_SERIES_NOT_FOUND%' then
        raise exception 'unexpected foreign write refusal: %', sqlerrm;
      end if;
  end;

  begin
    perform public.store_calculation_year_series(
      v_missing,
      'speicher-grenze-year-series/v1',
      2006,
      v_gzip_b,
      v_sha_b,
      41
    );
    raise exception 'a missing calculation accepted a year series';
  exception
    when insufficient_privilege then
      if sqlerrm not like '%PVN_YEAR_SERIES_NOT_FOUND%' then
        raise exception 'missing and foreign ids are distinguishable: %', sqlerrm;
      end if;
  end;

  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  begin
    perform public.load_calculation_year_series(v_owned);
    raise exception 'missing auth context was allowed to read';
  exception
    when insufficient_privilege then
      if sqlerrm not like '%PVN_YEAR_SERIES_UNAUTHENTICATED%' then
        raise exception 'unexpected anonymous refusal: %', sqlerrm;
      end if;
  end;

  begin
    execute 'select count(*) from private.calculation_year_series';
    raise exception 'authenticated read the private table';
  exception
    when insufficient_privilege then
      null;
  end;

  begin
    execute 'insert into private.calculation_year_series (calculation_id, format_version, weather_year, payload, sha256, uncompressed_bytes, compressed_bytes) values ($1, $2, 2006, $3, $4, 32, 50)'
      using v_owned, 'speicher-grenze-year-series/v1', decode(v_gzip_a, 'base64'), v_sha_a;
    raise exception 'authenticated wrote the private table';
  exception
    when insufficient_privilege then
      null;
  end;

  execute 'set local role anon';
  begin
    perform public.load_calculation_year_series(v_owned);
    raise exception 'anon executed the load function';
  exception
    when insufficient_privilege then
      null;
  end;

  execute 'set local role service_role';
  begin
    perform public.store_calculation_year_series(
      v_owned,
      'speicher-grenze-year-series/v1',
      2006,
      v_gzip_b,
      v_sha_b,
      41
    );
    raise exception 'service_role executed the store function';
  exception
    when insufficient_privilege then
      null;
  end;

  execute 'reset role';

  select sha256 into v_sha
    from private.calculation_year_series
   where calculation_id = v_owned;
  if v_sha is distinct from v_sha_a then
    raise exception 'a refused call changed the stored gzip';
  end if;

  if (select result_snapshot from public.calculations where id = v_legacy) is distinct from v_snapshot then
    raise exception 'the calculation without a year series was rewritten';
  end if;
  if exists (
    select 1 from private.calculation_year_series where calculation_id = v_legacy
  ) then
    raise exception 'the untouched calculation received a year series';
  end if;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  perform set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', v_a, 'role', 'authenticated')::text,
    true
  );
  delete from public.calculations where id = v_owned;

  execute 'reset role';
  if exists (select 1 from public.calculations where id = v_owned) then
    raise exception 'the calculation row survived deletion';
  end if;
  if exists (
    select 1 from private.calculation_year_series where calculation_id = v_owned
  ) then
    raise exception 'ON DELETE CASCADE left the year series behind';
  end if;
  if (select result_snapshot from public.calculations where id = v_legacy) is distinct from v_snapshot then
    raise exception 'deleting one calculation changed the other snapshot';
  end if;

  select md5(coalesce(string_agg(
           id::text || '|' || updated_at::text || '|' || md5(result_snapshot::text),
           ',' order by id), ''))
    into v_after
    from public.calculations
   where user_id not in (v_a, v_b);
  if v_before is distinct from v_after then
    raise exception 'existing calculations changed during the year-series check';
  end if;
end $$;

rollback;
