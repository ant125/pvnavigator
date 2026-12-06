-- Local security and concurrency check for robustness snapshot RPCs.
-- One transaction, always rolled back. Two accounts, A and B.

\set ON_ERROR_STOP on
begin;

do $$
declare
  v_a uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_calc_a uuid;
  v_calc_b uuid;
  v_missing uuid := gen_random_uuid();
  v_cont jsonb;
  v_keys_0 jsonb;
  v_keys_4 jsonb;
  v_order jsonb;
  v_incoming_0 jsonb;
  v_incoming_4 jsonb;
  v_result jsonb;
  v_payload jsonb;
  v_merge regprocedure :=
    'public.merge_calculation_robustness_batch(uuid,text,integer,jsonb,jsonb,jsonb,jsonb)'::regprocedure;
  v_finalize regprocedure :=
    'public.finalize_calculation_robustness_cohort(uuid,text,jsonb,jsonb)'::regprocedure;
  v_before text;
  v_after text;
  v_houses jsonb;
begin
  select md5(coalesce(string_agg(
           id::text || '|' || updated_at::text || '|' || md5(result_snapshot::text),
           ',' order by id), ''))
    into v_before
    from public.calculations;

  if has_function_privilege('public', v_merge, 'EXECUTE')
     or has_function_privilege('anon', v_merge, 'EXECUTE')
     or has_function_privilege('service_role', v_merge, 'EXECUTE')
     or has_function_privilege('authenticator', v_merge, 'EXECUTE')
     or has_function_privilege('public', v_finalize, 'EXECUTE')
     or has_function_privilege('anon', v_finalize, 'EXECUTE')
     or has_function_privilege('service_role', v_finalize, 'EXECUTE')
     or has_function_privilege('authenticator', v_finalize, 'EXECUTE') then
    raise exception 'a client role can execute a robustness merge function';
  end if;

  if not has_function_privilege('authenticated', v_merge, 'EXECUTE')
     or not has_function_privilege('authenticated', v_finalize, 'EXECUTE') then
    raise exception 'authenticated cannot execute the robustness merge functions';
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
      (v_a, 'robust-merge-a@example.test'),
      (v_b, 'robust-merge-b@example.test')
  ) as accounts(id, email);

  insert into auth.identities (
    id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at
  )
  select gen_random_uuid(), id, id::text, 'email',
         jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true),
         now(), now(), now()
  from (
    values
      (v_a, 'robust-merge-a@example.test'),
      (v_b, 'robust-merge-b@example.test')
  ) as accounts(id, email);

  v_cont := jsonb_build_object(
    'batchSize', 4,
    'householdCount', 8,
    'wasserWasserCount', 0,
    'bdewTechnicalSizeKwh', 10,
    'energyCapacityKwh', 8,
    'productionTechnicalSizeKwh', null
  );
  v_order := '["H0","H1","H2","H3","H4","H5","H6","H7"]'::jsonb;
  v_keys_0 := '["H0","H1","H2","H3"]'::jsonb;
  v_keys_4 := '["H4","H5","H6","H7"]'::jsonb;
  v_incoming_0 := jsonb_build_array(
    jsonb_build_object('houseId','H0','technicalSpeichergrenzeKwh',8,'eigenverbrauchKwh',1,'eigenverbrauchsquotePct',1,'autarkiePct',1,'netzbezugKwh',1,'einspeisungKwh',1),
    jsonb_build_object('houseId','H1','technicalSpeichergrenzeKwh',9,'eigenverbrauchKwh',1,'eigenverbrauchsquotePct',1,'autarkiePct',1,'netzbezugKwh',1,'einspeisungKwh',1),
    jsonb_build_object('houseId','H2','technicalSpeichergrenzeKwh',10,'eigenverbrauchKwh',1,'eigenverbrauchsquotePct',1,'autarkiePct',1,'netzbezugKwh',1,'einspeisungKwh',1),
    jsonb_build_object('houseId','H3','technicalSpeichergrenzeKwh',11,'eigenverbrauchKwh',1,'eigenverbrauchsquotePct',1,'autarkiePct',1,'netzbezugKwh',1,'einspeisungKwh',1)
  );
  v_incoming_4 := jsonb_build_array(
    jsonb_build_object('houseId','H4','technicalSpeichergrenzeKwh',8,'eigenverbrauchKwh',2,'eigenverbrauchsquotePct',2,'autarkiePct',2,'netzbezugKwh',2,'einspeisungKwh',2),
    jsonb_build_object('houseId','H5','technicalSpeichergrenzeKwh',9,'eigenverbrauchKwh',2,'eigenverbrauchsquotePct',2,'autarkiePct',2,'netzbezugKwh',2,'einspeisungKwh',2),
    jsonb_build_object('houseId','H6','technicalSpeichergrenzeKwh',10,'eigenverbrauchKwh',2,'eigenverbrauchsquotePct',2,'autarkiePct',2,'netzbezugKwh',2,'einspeisungKwh',2),
    jsonb_build_object('houseId','H7','technicalSpeichergrenzeKwh',11,'eigenverbrauchKwh',2,'eigenverbrauchsquotePct',2,'autarkiePct',2,'netzbezugKwh',2,'einspeisungKwh',2)
  );

  insert into public.calculations (
    user_id, product_key, name, input, result_snapshot,
    input_schema_version, result_schema_version
  ) values (
    v_a, 'speicher_grenze', 'A', '{}'::jsonb,
    jsonb_build_object(
      'robustnessContinuation', v_cont,
      'robustnessPartial', '{}'::jsonb
    ),
    'speicher-grenze-input/v1', 'speicher-grenze-result/v1'
  ) returning id into v_calc_a;

  insert into public.calculations (
    user_id, product_key, name, input, result_snapshot,
    input_schema_version, result_schema_version
  ) values (
    v_b, 'speicher_grenze', 'B', '{}'::jsonb,
    jsonb_build_object(
      'robustnessContinuation', v_cont,
      'robustnessPartial', '{}'::jsonb
    ),
    'speicher-grenze-input/v1', 'speicher-grenze-result/v1'
  ) returning id into v_calc_b;

  execute 'set local role authenticated';

  -- Unauthenticated
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  begin
    perform public.merge_calculation_robustness_batch(
      v_calc_a, 'household', 0, v_incoming_0, v_keys_0, v_order, v_cont
    );
    raise exception 'unauthenticated merge was allowed';
  exception
    when insufficient_privilege then null;
    when others then
      if sqlerrm not like '%PVN_ROBUSTNESS_UNAUTHENTICATED%' then
        raise;
      end if;
  end;

  -- Foreign calculation looks like not found
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', v_a, 'role', 'authenticated')::text,
    true
  );
  begin
    perform public.merge_calculation_robustness_batch(
      v_calc_b, 'household', 0, v_incoming_0, v_keys_0, v_order, v_cont
    );
    raise exception 'foreign merge was allowed';
  exception
    when insufficient_privilege then null;
    when others then
      if sqlerrm not like '%PVN_ROBUSTNESS_NOT_FOUND%' then
        raise;
      end if;
  end;

  begin
    perform public.merge_calculation_robustness_batch(
      v_missing, 'household', 0, v_incoming_0, v_keys_0, v_order, v_cont
    );
    raise exception 'missing merge was allowed';
  exception
    when insufficient_privilege then null;
    when others then
      if sqlerrm not like '%PVN_ROBUSTNESS_NOT_FOUND%' then
        raise;
      end if;
  end;

  -- Concurrent-style reverse order merges on owned calculation
  v_result := public.merge_calculation_robustness_batch(
    v_calc_a, 'household', 4, v_incoming_4, v_keys_4, v_order, v_cont
  );
  if (v_result ->> 'completed')::integer <> 4 then
    raise exception 'first reverse merge lost rows: %', v_result;
  end if;

  v_result := public.merge_calculation_robustness_batch(
    v_calc_a, 'household', 0, v_incoming_0, v_keys_0, v_order, v_cont
  );
  if (v_result ->> 'completed')::integer <> 8
     or (v_result ->> 'household_ready')::boolean is not true then
    raise exception 'second merge did not complete cohort: %', v_result;
  end if;

  -- Idempotent repeat
  v_result := public.merge_calculation_robustness_batch(
    v_calc_a, 'household', 0, v_incoming_0, v_keys_0, v_order, v_cont
  );
  if (v_result ->> 'completed')::integer <> 8 then
    raise exception 'repeat merge changed completion: %', v_result;
  end if;

  v_houses := v_result -> 'houses';
  if jsonb_array_length(v_houses) <> 8 then
    raise exception 'house count drifted';
  end if;
  if (v_houses -> 0 ->> 'houseId') is distinct from 'H0'
     or (v_houses -> 7 ->> 'houseId') is distinct from 'H7' then
    raise exception 'cohort order drifted: %', v_houses;
  end if;

  v_payload := jsonb_build_object(
    'cohortSize', 8,
    'householdAnnualKwh', 4000,
    'bdewTechnicalSizeKwh', 10,
    'energyCapacityKwh', 8,
    'sizeUnchangedCount', 0,
    'sizeFrequency', '[]'::jsonb,
    'ranges', '{}'::jsonb,
    'conclusionParagraphs', '[]'::jsonb,
    'houses', v_houses
  );
  v_result := public.finalize_calculation_robustness_cohort(
    v_calc_a, 'household', v_payload, v_cont
  );
  if (v_result ->> 'status') is distinct from 'complete' then
    raise exception 'finalize did not complete: %', v_result;
  end if;
  if (select result_snapshot ? 'robustnessContinuation' from public.calculations where id = v_calc_a) then
    raise exception 'continuation survived finalize';
  end if;
  if (select result_snapshot ? 'robustnessPartial' from public.calculations where id = v_calc_a) then
    raise exception 'partial survived finalize';
  end if;

  -- Late retry after complete must not reopen
  v_result := public.merge_calculation_robustness_batch(
    v_calc_a, 'household', 0, v_incoming_0, v_keys_0, v_order, v_cont
  );
  if (v_result ->> 'status') is distinct from 'already_complete' then
    raise exception 'late merge reopened pending: %', v_result;
  end if;
  if (select result_snapshot ? 'robustnessContinuation' from public.calculations where id = v_calc_a) then
    raise exception 'late merge restored continuation';
  end if;

  v_result := public.finalize_calculation_robustness_cohort(
    v_calc_a, 'household', v_payload, v_cont
  );
  if (v_result ->> 'status') is distinct from 'already_complete' then
    raise exception 'late finalize reopened pending: %', v_result;
  end if;

  -- Second user still independent
  perform set_config('request.jwt.claim.sub', v_b::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', v_b, 'role', 'authenticated')::text,
    true
  );
  v_result := public.merge_calculation_robustness_batch(
    v_calc_b, 'household', 0, v_incoming_0, v_keys_0, v_order, v_cont
  );
  if (v_result ->> 'completed')::integer <> 4 then
    raise exception 'user B merge failed: %', v_result;
  end if;
  if (select result_snapshot ? 'robustnessContinuation' from public.calculations where id = v_calc_b) is not true then
    raise exception 'user B continuation was cleared early';
  end if;

  execute 'reset role';
  delete from public.calculations where id in (v_calc_a, v_calc_b);
  delete from auth.identities where user_id in (v_a, v_b);
  delete from public.profiles where id in (v_a, v_b);
  delete from auth.users where id in (v_a, v_b);

  select md5(coalesce(string_agg(
           id::text || '|' || updated_at::text || '|' || md5(result_snapshot::text),
           ',' order by id), ''))
    into v_after
    from public.calculations;
  if v_before is distinct from v_after then
    raise exception 'existing calculations changed during the robustness merge check';
  end if;
end $$;

rollback;
