-- Citizen Reports engagement: reactions, private bookmarks, report follows, and threaded replies.
create table if not exists public.news_post_reactions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.news_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reaction text not null default 'like' check (reaction in ('like','helpful')),
  created_at timestamptz not null default now(),
  unique (post_id, user_id)
);
create index if not exists news_post_reactions_post_idx on public.news_post_reactions(post_id);
alter table public.news_post_reactions enable row level security;
revoke all on public.news_post_reactions from anon, authenticated;
grant select on public.news_post_reactions to anon, authenticated;
grant insert, delete on public.news_post_reactions to authenticated;
drop policy if exists "public read reactions on published posts" on public.news_post_reactions;
create policy "public read reactions on published posts" on public.news_post_reactions for select to anon, authenticated
using (exists (select 1 from public.news_posts p where p.id=post_id and p.status='published'));
drop policy if exists "members react to published posts" on public.news_post_reactions;
create policy "members react to published posts" on public.news_post_reactions for insert to authenticated
with check (user_id=(select auth.uid()) and exists (select 1 from public.news_posts p where p.id=post_id and p.status='published'));
drop policy if exists "members remove own reactions" on public.news_post_reactions;
create policy "members remove own reactions" on public.news_post_reactions for delete to authenticated
using (user_id=(select auth.uid()));

create table if not exists public.news_post_bookmarks (
  post_id uuid not null references public.news_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id,user_id)
);
alter table public.news_post_bookmarks enable row level security;
revoke all on public.news_post_bookmarks from anon, authenticated;
grant select, insert, delete on public.news_post_bookmarks to authenticated;
drop policy if exists "members read own report bookmarks" on public.news_post_bookmarks;
create policy "members read own report bookmarks" on public.news_post_bookmarks for select to authenticated using (user_id=(select auth.uid()));
drop policy if exists "members bookmark published reports" on public.news_post_bookmarks;
create policy "members bookmark published reports" on public.news_post_bookmarks for insert to authenticated
with check (user_id=(select auth.uid()) and exists (select 1 from public.news_posts p where p.id=post_id and p.status='published'));
drop policy if exists "members remove own report bookmarks" on public.news_post_bookmarks;
create policy "members remove own report bookmarks" on public.news_post_bookmarks for delete to authenticated using (user_id=(select auth.uid()));

create table if not exists public.news_post_follows (
  post_id uuid not null references public.news_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id,user_id)
);
alter table public.news_post_follows enable row level security;
revoke all on public.news_post_follows from anon, authenticated;
grant select, insert, delete on public.news_post_follows to authenticated;
drop policy if exists "members read own report follows" on public.news_post_follows;
create policy "members read own report follows" on public.news_post_follows for select to authenticated using (user_id=(select auth.uid()));
drop policy if exists "members follow published reports" on public.news_post_follows;
create policy "members follow published reports" on public.news_post_follows for insert to authenticated
with check (user_id=(select auth.uid()) and exists (select 1 from public.news_posts p where p.id=post_id and p.status='published'));
drop policy if exists "members unfollow own reports" on public.news_post_follows;
create policy "members unfollow own reports" on public.news_post_follows for delete to authenticated using (user_id=(select auth.uid()));

alter table public.news_comments add column if not exists parent_comment_id uuid references public.news_comments(id) on delete cascade;
create index if not exists news_comments_parent_idx on public.news_comments(parent_comment_id,created_at);
