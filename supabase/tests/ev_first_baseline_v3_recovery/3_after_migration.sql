-- Part 3 of 3: after supabase/migrations/20270101120000_….sql (first run, or again after the rollback).
do $$
declare
  v jsonb := pg_temp.rec_verdicts();
  v_expected jsonb := '{"plain":"usable","v2":"legacy-ev-first-baseline"}';
begin
  perform pg_temp.rec_assert_unchanged('migration');
  if exists (select 1 from rec_src where tag = 'v3') then
    v_expected := v_expected || '{"v3":"usable"}';
  end if;
  if v <> v_expected then
    raise exception 'verdicts after migration: %, expected %', v, v_expected;
  end if;
  if pg_temp.rec_readable() <> (select count(*) from rec_src) then
    raise exception 'an evaluation is not readable after the migration';
  end if;
  raise notice 'baseline v3 migration: stored rows unchanged, all % evaluations readable', (select count(*) from rec_src);
end $$;
rollback;
