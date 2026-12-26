-- Prevent old publisher items from being claimed even when their discovery record is recent.
create or replace function public.claudia_source_date_is_current(source_date text)
returns boolean
language plpgsql
stable
set search_path=public
as $$
declare
  parsed timestamptz;
begin
  if source_date is null or btrim(source_date)='' then
    return true;
  end if;
  begin
    parsed:=source_date::timestamptz;
  exception when others then
    -- Unknown date formats remain eligible for the writer's explicit date check.
    return true;
  end;
  return parsed>=now()-interval '30 days';
end;
$$;

revoke all on function public.claudia_source_date_is_current(text) from public,anon,authenticated;
grant execute on function public.claudia_source_date_is_current(text) to service_role;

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
    order by l.discovered_at desc,t.priority desc,t.available_at asc,t.created_at asc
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
