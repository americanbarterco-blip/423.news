-- Utility Watch: durable state for two-successful-check outage clearance.
-- This table is used only by the utility-alerts Edge Function (service_role).
create table if not exists public.news_utility_active_events (
  id text primary key check (id like 'odin:%'),
  county text not null,
  meters integer not null check (meters > 0),
  utilities jsonb not null default '[]'::jsonb,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  missing_checks integer not null default 0 check (missing_checks >= 0),
  resolved_at timestamptz
);

create index if not exists news_utility_active_events_unresolved_idx
  on public.news_utility_active_events (last_seen_at)
  where resolved_at is null;

alter table public.news_utility_active_events enable row level security;
revoke all on table public.news_utility_active_events from public, anon, authenticated;
grant all on table public.news_utility_active_events to service_role;
