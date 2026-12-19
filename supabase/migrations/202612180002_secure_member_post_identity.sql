-- Members may only create posts under their own authenticated identity.
drop policy if exists "signed-in can post" on public.news_posts;
create policy "members can post as themselves"
  on public.news_posts for insert
  to authenticated
  with check (
    author_id = (select auth.uid())
    or public.news_is_staff()
  );
