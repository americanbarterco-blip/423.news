-- 423 Perks merchant portal, offer management and one-time QR redemption.
-- Additive migration. Existing news_perks, news_perk_claims and member accounts remain in place.

create table if not exists public.news_perk_merchants (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null unique references auth.users(id) on delete cascade,
  business_name text not null check (char_length(business_name) between 2 and 120),
  email text not null,
  phone text,
  website text,
  area text,
  city text,
  address text,
  category text,
  description text,
  status text not null default 'pending'
    check (status in ('pending','approved','rejected','suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.news_perks
  add column if not exists merchant_id uuid
  references public.news_perk_merchants(id) on delete set null;
alter table public.news_perk_merchants add column if not exists city text;
alter table public.news_perk_merchants add column if not exists address text;
alter table public.news_perk_merchants add column if not exists category text;
alter table public.news_perks add column if not exists redemptions_count integer not null default 0;

create index if not exists news_perks_merchant_idx
  on public.news_perks(merchant_id, created_at desc);

create table if not exists public.news_perk_redemption_log (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null unique references public.news_perk_claims(id),
  merchant_id uuid not null references public.news_perk_merchants(id),
  perk_id uuid references public.news_perks(id),
  redeemed_by uuid not null references auth.users(id),
  redeemed_at timestamptz not null default now()
);
alter table public.news_perk_redemption_log add column if not exists perk_id uuid references public.news_perks(id);
create index if not exists news_perk_redemption_merchant_date_idx
  on public.news_perk_redemption_log(merchant_id, redeemed_at desc);

create table if not exists public.news_perk_tokens (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references public.news_perk_claims(id) on delete cascade,
  token_hash bytea not null unique,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists news_perk_tokens_claim_idx
  on public.news_perk_tokens(claim_id, created_at desc);

alter table public.news_perk_merchants enable row level security;
alter table public.news_perk_redemption_log enable row level security;
alter table public.news_perk_tokens enable row level security;
alter table public.news_perks enable row level security;

grant select, insert, update on public.news_perk_merchants to authenticated;
grant select on public.news_perk_redemption_log to authenticated;
grant select, insert, update on public.news_perks to authenticated;
grant select on public.news_perks to anon;

-- Merchant owners can register and read their own profile. Only staff can change approval status.
do $merchant_policies$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='news_perk_merchants' and policyname='perk_merchant_owner_read') then
    create policy perk_merchant_owner_read on public.news_perk_merchants
      for select to authenticated using (owner_user_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='news_perk_merchants' and policyname='perk_merchant_owner_register') then
    create policy perk_merchant_owner_register on public.news_perk_merchants
      for insert to authenticated with check (owner_user_id = (select auth.uid()) and status = 'pending');
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='news_perk_merchants' and policyname='perk_merchant_staff_read') then
    create policy perk_merchant_staff_read on public.news_perk_merchants
      for select to authenticated using (
        exists (select 1 from public.news_profiles p where p.id = (select auth.uid()) and p.role in ('editor','admin'))
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='news_perk_merchants' and policyname='perk_merchant_staff_update') then
    create policy perk_merchant_staff_update on public.news_perk_merchants
      for update to authenticated using (
        exists (select 1 from public.news_profiles p where p.id = (select auth.uid()) and p.role in ('editor','admin'))
      ) with check (
        exists (select 1 from public.news_profiles p where p.id = (select auth.uid()) and p.role in ('editor','admin'))
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='news_perk_redemption_log' and policyname='perk_merchant_redemption_read') then
    create policy perk_merchant_redemption_read on public.news_perk_redemption_log
      for select to authenticated using (
        exists (select 1 from public.news_perk_merchants m where m.id = merchant_id and m.owner_user_id = (select auth.uid()))
      );
  end if;
end;
$merchant_policies$;

-- Merchants can only read their own offers and submit offers in a non-public state.
do $offer_policies$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='news_perks' and policyname='perk_merchant_owner_read_offers') then
    create policy perk_merchant_owner_read_offers on public.news_perks
      for select to authenticated using (
        merchant_id is not null and exists (
          select 1 from public.news_perk_merchants m where m.id = merchant_id and m.owner_user_id = (select auth.uid())
        )
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='news_perks' and policyname='perk_merchant_owner_create_offer') then
    create policy perk_merchant_owner_create_offer on public.news_perks
      for insert to authenticated with check (
        status = 'paused' and featured = false and exists (
          select 1 from public.news_perk_merchants m where m.id = merchant_id and m.owner_user_id = (select auth.uid()) and m.status = 'approved'
        )
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='news_perks' and policyname='perk_merchant_owner_pause_offer') then
    create policy perk_merchant_owner_pause_offer on public.news_perks
      for update to authenticated using (
        exists (select 1 from public.news_perk_merchants m where m.id = merchant_id and m.owner_user_id = (select auth.uid()) and m.status = 'approved')
      ) with check (
        status = 'paused' and featured = false and exists (
          select 1 from public.news_perk_merchants m where m.id = merchant_id and m.owner_user_id = (select auth.uid()) and m.status = 'approved'
        )
      );
  end if;
end;
$offer_policies$;

-- Prevent merchant owners from changing moderation state, ownership, or server-maintained counters.
create or replace function public.guard_news_perk_merchant_offer()
returns trigger language plpgsql set search_path = pg_catalog, public, auth as $offer_guard$
begin
  if exists (select 1 from public.news_perk_merchants m where m.id = old.merchant_id and m.owner_user_id = (select auth.uid())) then
    if new.merchant_id is distinct from old.merchant_id
      or new.advertiser is distinct from old.advertiser
      or new.code_prefix is distinct from old.code_prefix
      or (new.max_claims is not null and new.max_claims < old.claims_count)
      or new.claims_count is distinct from old.claims_count
      or new.redemptions_count is distinct from old.redemptions_count
      or new.featured is distinct from false
      or new.unlock_type is distinct from 'free'
      or new.coin_cost is distinct from 0 then
      raise exception 'Merchant accounts cannot change offer ownership, moderation or counters.';
    end if;
  end if;
  return new;
end;
$offer_guard$;
drop trigger if exists guard_news_perk_merchant_offer on public.news_perks;
create trigger guard_news_perk_merchant_offer before update on public.news_perks
for each row execute function public.guard_news_perk_merchant_offer();

-- Members receive short-lived QR tokens only for their own unredeemed merchant coupons.
create or replace function public.perk_issue_redemption_token(p_claim_id uuid)
returns text language plpgsql security definer
set search_path = pg_catalog, public, pg_temp
as $issue$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_status text;
  v_merchant_id uuid;
  v_offer_status text;
  v_starts_on date;
  v_ends_on date;
  v_merchant_status text;
  v_token text;
begin
  if v_uid is null then raise exception 'Sign in required.'; end if;
  select c.user_id, c.status, p.merchant_id, p.status, p.starts_on, p.ends_on
    into v_owner, v_status, v_merchant_id, v_offer_status, v_starts_on, v_ends_on
  from public.news_perk_claims c
  join public.news_perks p on p.id = c.perk_id
  where c.id = p_claim_id
  for update of c, p;
  if v_owner is distinct from v_uid then raise exception 'Coupon not found.'; end if;
  if v_status = 'used' then raise exception 'Coupon already redeemed.'; end if;
  if v_merchant_id is null then raise exception 'This coupon does not support merchant QR redemption.'; end if;
  if v_offer_status <> 'published' then raise exception 'Offer is not currently redeemable.'; end if;
  if v_starts_on is not null and v_starts_on > current_date then raise exception 'Offer has not started.'; end if;
  if v_ends_on is not null and v_ends_on < current_date then raise exception 'Offer has expired.'; end if;
  select status into v_merchant_status from public.news_perk_merchants where id = v_merchant_id;
  if v_merchant_status is distinct from 'approved' then raise exception 'Merchant is not currently approved.'; end if;
  update public.news_perk_tokens set consumed_at = now() where claim_id = p_claim_id and consumed_at is null;
  v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.news_perk_tokens(claim_id, token_hash, expires_at)
    values (p_claim_id, digest(v_token, 'sha256'), now() + interval '60 seconds');
  return v_token;
end;
$issue$;

-- Merchant redemption is atomic, merchant-scoped and one-time only.
create or replace function public.perk_merchant_redeem(p_code text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, pg_temp
as $redeem$
declare
  v_uid uuid := auth.uid();
  v_token_id uuid;
  v_claim_id uuid;
  v_claim_status text;
  v_merchant_id uuid;
  v_perk_id uuid;
  v_offer_status text;
  v_starts_on date;
  v_ends_on date;
  v_merchant_status text;
begin
  if v_uid is null then return jsonb_build_object('success', false, 'message', 'Sign in required.'); end if;
  if coalesce(trim(p_code), '') = '' then return jsonb_build_object('success', false, 'message', 'QR token required.'); end if;
  select id, claim_id into v_token_id, v_claim_id
  from public.news_perk_tokens
  where token_hash = digest(trim(p_code), 'sha256') and consumed_at is null and expires_at > now()
  for update;
  if v_token_id is null then return jsonb_build_object('success', false, 'message', 'QR code expired or already used. Ask the customer to generate a new one.'); end if;
  select c.status, p.merchant_id, p.id, p.status, p.starts_on, p.ends_on
    into v_claim_status, v_merchant_id, v_perk_id, v_offer_status, v_starts_on, v_ends_on
  from public.news_perk_claims c
  join public.news_perks p on p.id = c.perk_id
  where c.id = v_claim_id
  for update of c, p;
  if v_claim_status is null or v_claim_status = 'used' then return jsonb_build_object('success', false, 'message', 'Coupon already redeemed or invalid.'); end if;
  if v_merchant_id is null then return jsonb_build_object('success', false, 'message', 'Offer is not linked to a merchant account.'); end if;
  if v_offer_status <> 'published' then return jsonb_build_object('success', false, 'message', 'Offer is not currently redeemable.'); end if;
  if v_starts_on is not null and v_starts_on > current_date then return jsonb_build_object('success', false, 'message', 'Offer has not started.'); end if;
  if v_ends_on is not null and v_ends_on < current_date then return jsonb_build_object('success', false, 'message', 'Offer has expired.'); end if;
  select status into v_merchant_status from public.news_perk_merchants
    where id = v_merchant_id and owner_user_id = v_uid for update;
  if v_merchant_status is distinct from 'approved' then return jsonb_build_object('success', false, 'message', 'You are not authorized to redeem this merchant coupon.'); end if;
  insert into public.news_perk_redemption_log(claim_id, merchant_id, perk_id, redeemed_by)
    values (v_claim_id, v_merchant_id, v_perk_id, v_uid);
  update public.news_perk_claims set status = 'used' where id = v_claim_id and status <> 'used';
  if not found then raise exception 'Coupon was already redeemed.'; end if;
  update public.news_perks set redemptions_count = coalesce(redemptions_count,0) + 1 where id = v_perk_id;
  update public.news_perk_tokens set consumed_at = now() where id = v_token_id;
  return jsonb_build_object('success', true, 'message', 'Coupon successfully redeemed.');
exception when unique_violation then
  return jsonb_build_object('success', false, 'message', 'Coupon already redeemed.');
end;
$redeem$;

revoke all on function public.perk_issue_redemption_token(uuid) from public;
revoke all on function public.perk_merchant_redeem(text) from public;
grant execute on function public.perk_issue_redemption_token(uuid) to authenticated;
grant execute on function public.perk_merchant_redeem(text) to authenticated;
