-- Keep public member cards limited to display name and avatar.
-- Signed-in members can read the private fields on their own profile only.
revoke select on table public.news_profiles from public, anon, authenticated;
grant select (id, display_name, avatar_url) on table public.news_profiles to anon, authenticated;
grant select (role, promo_optin, promo_optin_at) on table public.news_profiles to authenticated;

drop policy if exists "profiles readable" on public.news_profiles;
drop policy if exists "members read own profile" on public.news_profiles;
create policy "public member cards"
  on public.news_profiles for select
  to anon
  using (true);
create policy "members read own profile"
  on public.news_profiles for select
  to authenticated
  using (id = (select auth.uid()));
