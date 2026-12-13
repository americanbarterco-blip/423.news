-- Claudia event-centred newsroom graph and dependent assignments.
-- Additive only: existing leads/tasks/evidence/media/drafts remain intact.
create table if not exists public.claudia_story_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  summary text not null default '',
  geography text not null default '423 region',
  event_type text not null default 'developing_story',
  status text not null default 'developing' check (status in ('developing','monitoring','resolved','closed','archived')),
  event_started_at timestamptz,
  event_updated_at timestamptz not null default now(),
  created_by text not null default 'claudia',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.claudia_event_leads (
  event_id uuid not null references public.claudia_story_events(id) on delete cascade,
  lead_id uuid not null references public.claudia_story_leads(id) on delete cascade,
  relationship text not null default 'related' check (relationship in ('primary','related','update','corroboration','contradiction','possible_duplicate')),
  confidence numeric(4,3) not null default 0.500 check (confidence >= 0 and confidence <= 1),
  match_reason text not null default '',
  review_status text not null default 'pending' check (review_status in ('pending','accepted','rejected')),
  linked_by text not null default 'claudia',
  created_at timestamptz not null default now(),
  primary key(event_id,lead_id)
);
alter table public.claudia_research_tasks add column if not exists event_id uuid references public.claudia_story_events(id) on delete set null, add column if not exists parent_task_id uuid references public.claudia_research_tasks(id) on delete set null;
alter table public.claudia_story_evidence add column if not exists event_id uuid references public.claudia_story_events(id) on delete set null;
alter table public.claudia_story_media add column if not exists event_id uuid references public.claudia_story_events(id) on delete set null;
alter table public.claudia_story_drafts add column if not exists event_id uuid references public.claudia_story_events(id) on delete set null;
create table if not exists public.claudia_task_dependencies (
  task_id uuid not null references public.claudia_research_tasks(id) on delete cascade,
  depends_on_task_id uuid not null references public.claudia_research_tasks(id) on delete cascade,
  dependency_type text not null default 'blocks' check (dependency_type in ('blocks','informs','reviews')),
  created_at timestamptz not null default now(),
  primary key(task_id,depends_on_task_id),
  check (task_id <> depends_on_task_id)
);
create index if not exists claudia_events_status_updated_idx on public.claudia_story_events(status,event_updated_at desc);
create index if not exists claudia_event_leads_lead_idx on public.claudia_event_leads(lead_id);
create index if not exists claudia_event_leads_review_idx on public.claudia_event_leads(review_status,confidence desc);
create index if not exists claudia_tasks_event_status_idx on public.claudia_research_tasks(event_id,status,priority desc);
create index if not exists claudia_tasks_parent_idx on public.claudia_research_tasks(parent_task_id);
create index if not exists claudia_task_dependencies_reverse_idx on public.claudia_task_dependencies(depends_on_task_id);
create index if not exists claudia_evidence_event_idx on public.claudia_story_evidence(event_id,observed_at desc);
create index if not exists claudia_media_event_idx on public.claudia_story_media(event_id,created_at desc);
create index if not exists claudia_drafts_event_idx on public.claudia_story_drafts(event_id,updated_at desc);
create or replace function public.claudia_add_task_dependency(p_task_id uuid,p_depends_on_task_id uuid,p_dependency_type text default 'blocks')
returns void language plpgsql security definer set search_path=public as $$
declare cycle_found boolean;
begin
 if p_task_id is null or p_depends_on_task_id is null or p_task_id=p_depends_on_task_id then raise exception 'Invalid task dependency'; end if;
 if p_dependency_type not in ('blocks','informs','reviews') then raise exception 'Invalid dependency type'; end if;
 perform pg_advisory_xact_lock(hashtext('claudia_task_dependency_graph'));
 with recursive reachable(id) as (
   select p_depends_on_task_id
   union
   select d.depends_on_task_id from public.claudia_task_dependencies d join reachable r on d.task_id=r.id
 ) select exists(select 1 from reachable where id=p_task_id) into cycle_found;
 if cycle_found then raise exception 'Dependency would create a cycle'; end if;
 insert into public.claudia_task_dependencies(task_id,depends_on_task_id,dependency_type)
 values(p_task_id,p_depends_on_task_id,p_dependency_type)
 on conflict(task_id,depends_on_task_id) do update set dependency_type=excluded.dependency_type;
end; $$;
alter table public.claudia_story_events enable row level security;
alter table public.claudia_event_leads enable row level security;
alter table public.claudia_task_dependencies enable row level security;
revoke all on public.claudia_story_events,public.claudia_event_leads,public.claudia_task_dependencies from anon,authenticated;
grant all on public.claudia_story_events,public.claudia_event_leads,public.claudia_task_dependencies to service_role;
revoke all on function public.claudia_add_task_dependency(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.claudia_add_task_dependency(uuid,uuid,text) to service_role;
