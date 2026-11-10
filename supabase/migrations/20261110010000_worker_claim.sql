-- Job claiming for the Mac mini worker (CLAUDE.md §5).
-- Called with the service role key only.

-- exclude_ids: jobs already handled in this run, so a failure is retried on the next run, not immediately.
create or replace function claim_ai_job(exclude_ids bigint[] default '{}')
returns setof ai_jobs
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Recover jobs stuck in 'running' for more than 30 minutes.
  update ai_jobs
     set status = case when attempts >= 3 then 'failed' else 'pending' end,
         locked_at = null,
         error = coalesce(error, 'lock expired'),
         finished_at = case when attempts >= 3 then now() else null end
   where status = 'running'
     and locked_at < now() - interval '30 minutes';

  return query
  update ai_jobs j
     set status = 'running',
         locked_at = now(),
         attempts = j.attempts + 1
   where j.id = (
     select id from ai_jobs
      where status = 'pending'
        and not (id = any(exclude_ids))
      order by id
      limit 1
      for update skip locked
   )
  returning j.*;
end;
$$;

revoke all on function claim_ai_job(bigint[]) from public, anon, authenticated;
grant execute on function claim_ai_job(bigint[]) to service_role;
