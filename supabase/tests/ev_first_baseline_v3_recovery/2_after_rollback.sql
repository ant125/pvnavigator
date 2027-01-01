-- Part 2 of 3: after supabase/rollback/20270101120000_….rollback.sql.
do $$
declare v jsonb := pg_temp.rec_verdicts();
begin
  perform pg_temp.rec_assert_unchanged('rollback');
  -- Restored rule: v2 usable again; v3 is unknown to it and refused, never reinterpreted.
  if v <> '{"plain":"usable","v2":"usable","v3":"invalid"}'::jsonb then
    raise exception 'verdicts after rollback: %', v;
  end if;
  if pg_temp.rec_readable() <> 3 then
    raise exception 'an evaluation is not readable after the rollback';
  end if;
  raise notice 'baseline v3 rollback: stored rows unchanged, v3 kept and refused for new jobs';
end $$;
