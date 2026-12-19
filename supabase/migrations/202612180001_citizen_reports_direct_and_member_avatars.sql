-- Citizen Reports are member social posts, not editorial article submissions.
-- Community posts are published explicitly by the member-facing client; this migration
-- adds the single public profile image used on the community feed.
alter table public.news_profiles add column if not exists avatar_url text;
alter table public.news_profiles drop constraint if exists news_profiles_avatar_url_length;
alter table public.news_profiles add constraint news_profiles_avatar_url_length
  check (avatar_url is null or char_length(avatar_url) <= 1000);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('member-avatars','member-avatars',true,3145728,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "member avatars public read" on storage.objects;
create policy "member avatars public read" on storage.objects for select to anon, authenticated using (bucket_id='member-avatars');

drop policy if exists "members upload own avatar" on storage.objects;
create policy "members upload own avatar" on storage.objects for insert to authenticated
with check (bucket_id='member-avatars' and (storage.foldername(name))[1]=(select auth.uid())::text and name=(select auth.uid())::text || '/avatar');

drop policy if exists "members replace own avatar" on storage.objects;
create policy "members replace own avatar" on storage.objects for update to authenticated
using (bucket_id='member-avatars' and (storage.foldername(name))[1]=(select auth.uid())::text and name=(select auth.uid())::text || '/avatar')
with check (bucket_id='member-avatars' and (storage.foldername(name))[1]=(select auth.uid())::text and name=(select auth.uid())::text || '/avatar');

drop policy if exists "members delete own avatar" on storage.objects;
create policy "members delete own avatar" on storage.objects for delete to authenticated
using (bucket_id='member-avatars' and (storage.foldername(name))[1]=(select auth.uid())::text and name=(select auth.uid())::text || '/avatar');
