-- Keep older clients compatible while ensuring authenticated posts are attributed
-- to the signed-in account before the INSERT RLS check runs.
create or replace function public.news_posts_set_member_identity()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if (select auth.uid()) is not null then
    if new.author_id is null then
      new.author_id := (select auth.uid());
    end if;
    if new.author_id = (select auth.uid()) then
      select p.display_name into new.author_name
      from public.news_profiles p
      where p.id = (select auth.uid());
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists news_posts_set_member_identity on public.news_posts;
create trigger news_posts_set_member_identity
before insert on public.news_posts
for each row execute function public.news_posts_set_member_identity();
