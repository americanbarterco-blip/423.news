-- Keep current reporting ahead of older items, then prioritize high-impact local coverage.
create or replace function public.claudia_claim_research_task(worker_id text)
returns setof public.claudia_research_tasks
language plpgsql
security definer
set search_path=public
as $$
begin
  return query
  with picked as (
    select t.id
    from public.claudia_research_tasks t
    join public.claudia_story_leads l on l.id=t.lead_id
    where t.status='queued'
      and t.available_at<=now()
      and t.attempt_count<t.max_attempts
      and l.status in ('new','researching')
      and l.discovered_at>=now()-interval '30 days'
      and public.claudia_source_date_is_current(l.published)
      and coalesce(nullif(t.result->>'lead_url',''),l.url,'')<>''
    order by
      date_trunc('day',coalesce(public.claudia_source_date_value(l.published),l.discovered_at)) desc,
      t.priority desc,
      coalesce(public.claudia_source_date_value(l.published),l.discovered_at) desc,
      l.discovered_at desc,
      t.available_at asc,
      t.created_at asc
    limit 1
    for update of t skip locked
  )
  update public.claudia_research_tasks t
  set status='in_progress',
      result=coalesce(t.result,'{}'::jsonb) || jsonb_build_object(
        'lead_url',coalesce(nullif(t.result->>'lead_url',''),l.url),
        'source',coalesce(nullif(t.result->>'source',''),l.source_name,'Unknown source'),
        'summary',coalesce(nullif(t.result->>'summary',''),l.summary,'')
      ),
      locked_at=now(),
      locked_by=worker_id,
      attempt_count=t.attempt_count+1,
      updated_at=now()
  from picked p
  join public.claudia_story_leads l on l.id=(
    select lead_id from public.claudia_research_tasks where id=p.id
  )
  where t.id=p.id
  returning t.*;
end;
$$;

revoke all on function public.claudia_claim_research_task(text) from public,anon,authenticated;
grant execute on function public.claudia_claim_research_task(text) to service_role;
