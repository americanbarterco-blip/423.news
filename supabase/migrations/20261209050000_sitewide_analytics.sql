-- 423.news site-wide, first-party analytics.
create table if not exists public.site_analytics_events (
  id bigint generated always as identity primary key,
  event_type text not null check (event_type in (
    'page_view','page_engagement','article_view','video_play','download',
    'search','signup','login','app_install','share','outbound_click','report_submit'
  )),
  visitor_id uuid not null,
  session_id uuid not null,
  path text not null default '' check (length(path) <= 500),
  page_title text not null default '' check (length(page_title) <= 300),
  referrer text not null default '' check (length(referrer) <= 500),
  device_type text not null default 'unknown' check (device_type in ('mobile','tablet','desktop','unknown')),
  item_id text not null default '' check (length(item_id) <= 160),
  item_name text not null default '' check (length(item_name) <= 300),
  duration_ms integer not null default 0 check (duration_ms between 0 and 3600000),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists site_analytics_created_at_idx on public.site_analytics_events(created_at desc);
create index if not exists site_analytics_path_created_idx on public.site_analytics_events(path,created_at desc);
create index if not exists site_analytics_event_created_idx on public.site_analytics_events(event_type,created_at desc);
create index if not exists site_analytics_visitor_created_idx on public.site_analytics_events(visitor_id,created_at desc);
alter table public.site_analytics_events enable row level security;
revoke all on public.site_analytics_events from public, anon, authenticated;
grant all on public.site_analytics_events to service_role;

create or replace function public.site_analytics_admin_stats(p_days integer default 30)
returns jsonb
language sql
security definer
set search_path = public, auth
as $$
with bounds as (
  select now() - make_interval(days => greatest(1, least(coalesce(p_days,30),365))) as since
),
events as (
  select e.* from public.site_analytics_events e, bounds b where e.created_at >= b.since
),
daily as (
  select date_trunc('day',created_at)::date as day,
         count(*) filter (where event_type='page_view') as page_views,
         count(distinct visitor_id) as visitors
  from events group by 1 order by 1
),
pages as (
  select path, count(*) filter (where event_type in ('page_view','article_view')) as views,
         count(distinct visitor_id) as visitors,
         coalesce(sum(duration_ms) filter (where event_type='page_engagement'),0) as engagement_ms
  from events where path <> '' group by path order by views desc limit 20
),
types as (
  select event_type,count(*) as total from events group by event_type
)
select jsonb_build_object(
  'period_days', greatest(1,least(coalesce(p_days,30),365)),
  'page_views', (select count(*) from events where event_type in ('page_view','article_view')),
  'unique_visitors', (select count(distinct visitor_id) from events),
  'sessions', (select count(distinct session_id) from events),
  'active_sessions_15m', (select count(distinct session_id) from public.site_analytics_events where created_at >= now()-interval '15 minutes'),
  'downloads', (select count(*) from events where event_type='download'),
  'signups', (select count(*) from events where event_type='signup'),
  'video_plays', (select count(*) from events where event_type='video_play'),
  'searches', (select count(*) from events where event_type='search'),
  'avg_engagement_seconds', coalesce((select round(avg(duration_ms)::numeric/1000,1) from events where event_type='page_engagement' and duration_ms>0),0),
  'registered_profiles', (select count(*) from public.news_profiles),
  'registered_accounts', (select count(*) from auth.users),
  'daily', coalesce((select jsonb_agg(to_jsonb(d) order by d.day) from daily d),'[]'::jsonb),
  'top_pages', coalesce((select jsonb_agg(to_jsonb(p)) from pages p),'[]'::jsonb),
  'event_breakdown', coalesce((select jsonb_object_agg(t.event_type,t.total) from types t),'{}'::jsonb)
);
$$;
revoke all on function public.site_analytics_admin_stats(integer) from public, anon, authenticated;
grant execute on function public.site_analytics_admin_stats(integer) to service_role;
