create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.enforce_confirmed_citizen_email()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, auth, public
as $$
begin
  if new.section = 'community' then
    if new.author_id is null or not exists (
      select 1
      from auth.users u
      where u.id = new.author_id
        and u.email_confirmed_at is not null
    ) then
      raise exception 'email_not_confirmed: verify your email before submitting a Citizen423Report'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.enforce_confirmed_citizen_email() from public, anon, authenticated;

drop trigger if exists enforce_confirmed_citizen_email on public.news_posts;
create trigger enforce_confirmed_citizen_email
before insert or update of section, author_id on public.news_posts
for each row
execute function private.enforce_confirmed_citizen_email();
