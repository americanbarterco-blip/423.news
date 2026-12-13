-- Respect prerequisite tasks when leasing work; retain stale-lease recovery.
create or replace function public.claudia_claim_research_task(worker_id text)
returns setof public.claudia_research_tasks
language plpgsql security definer set search_path=public
as $$
begin
  return query
  with picked as (
    select t.id from public.claudia_research_tasks t
    where t.attempt_count < t.max_attempts
      and ((t.status='queued' and t.available_at<=now())
        or (t.status='in_progress' and t.locked_at < now()-interval '30 minutes'))
      and not exists (
        select 1 from public.claudia_task_dependencies d
        join public.claudia_research_tasks prerequisite on prerequisite.id=d.depends_on_task_id
        where d.task_id=t.id and d.dependency_type='blocks'
          and prerequisite.status <> 'completed'
      )
    order by t.priority desc,t.available_at asc,t.created_at asc
    limit 1 for update of t skip locked
  )
  update public.claudia_research_tasks t
  set status='in_progress',locked_at=now(),locked_by=worker_id,
      attempt_count=t.attempt_count+1,updated_at=now()
  from picked where t.id=picked.id returning t.*;
end; $$;
revoke all on function public.claudia_claim_research_task(text) from public,anon,authenticated;
grant execute on function public.claudia_claim_research_task(text) to service_role;
