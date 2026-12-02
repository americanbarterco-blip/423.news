-- Store only a one-way digest of short-lived QR tokens.
alter table public.news_perk_tokens add column if not exists token_hash bytea;
update public.news_perk_tokens
  set token_hash = digest(token, 'sha256')
  where token_hash is null and token is not null;
alter table public.news_perk_tokens alter column token_hash set not null;
create unique index if not exists news_perk_tokens_hash_uidx
  on public.news_perk_tokens(token_hash);
alter table public.news_perk_tokens drop column if exists token;
