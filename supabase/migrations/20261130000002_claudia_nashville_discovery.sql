-- Isolated Nashville source intake; never queried by the 423.news auto-publisher.
create table if not exists public.claudia_nashville_story_leads
  (like public.claudia_story_leads including all);
alter table public.claudia_nashville_story_leads enable row level security;
alter table public.claudia_nashville_story_leads force row level security;
revoke all on public.claudia_nashville_story_leads from anon, authenticated;
grant all on public.claudia_nashville_story_leads to service_role;
create index if not exists claudia_nashville_story_leads_status_time
  on public.claudia_nashville_story_leads(status, discovered_at desc);
create index if not exists claudia_nashville_story_leads_source_time
  on public.claudia_nashville_story_leads(source_name, discovered_at desc);
