-- 423 Perks merchant portal and one-time redemption support.
-- Apply only after reviewing the current news_perks/news_perk_claims schema.

create table if not exists public.news_perk_merchants (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  business_name text not null,
  email text not null,
  phone text,
  website text,
  area text,
  description text,
  status text not null default 'pending'
    check (status in ('pending','approved','rejected','suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_user_id)
);

alter table public.news_perks
  add column if not exists merchant_id uuid
  references public.news_perk_merchants(id) on delete set null;

create index if not exists news_perks_merchant_idx
  on public.news_perks(merchant_id, created_at desc);

create table if not exists public.news_perk_redemption_log (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null unique
    references public.news_perk_claims(id),
  merchant_id uuid not null
    references public.news_perk_merchants(id),
  redeemed_by uuid not null references auth.users(id),
  redeemed_at timestamptz not null default now()
);

create index if not exists news_perk_redemption_merchant_date_idx
  on public.news_perk_redemption_log(merchant_id, redeemed_at desc);

alter table public.news_perk_merchants enable row level security;
alter table public.news_perk_redemption_log enable row level security;

-- Merchant owners may see their own profile and create a pending application.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='news_perk_merchants'
      and policyname='perk_merchant_owner_read'
  ) then
    create policy perk_merchant_owner_read on public.news_perk_merchants
      for select to authenticated using (owner_user_id = auth.uid());
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='news_perk_merchants'
      and policyname='perk_merchant_owner_register'
  ) then
    create policy perk_merchant_owner_register on public.news_perk_merchants
      for insert to authenticated
      with check (owner_user_id = auth.uid() and status = 'pending');
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='news_perk_redemption_log'
      and policyname='perk_merchant_redemption_read'
  ) then
    create policy perk_merchant_redemption_read on public.news_perk_redemption_log
      for select to authenticated using (
        exists (
          select 1 from public.news_perk_merchants m
          where m.id = merchant_id and m.owner_user_id = auth.uid()
        )
      );
  end if;
end $$;

-- Existing editor/admin roles are stored in news_profiles.
do $
begin
  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='news_perk_merchants'
      and policyname='perk_merchant_staff_read'
  ) then
    create policy perk_merchant_staff_read on public.news_perk_merchants
      for select to authenticated using (
        exists (select 1 from public.news_profiles p
          where p.id = auth.uid() and p.role in ('editor','admin'))
      );
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='news_perk_merchants'
      and policyname='perk_merchant_staff_update'
  ) then
    create policy perk_merchant_staff_update on public.news_perk_merchants
      for update to authenticated using (
        exists (select 1 from public.news_profiles p
          where p.id = auth.uid() and p.role in ('editor','admin'))
      ) with check (
        exists (select 1 from public.news_profiles p
          where p.id = auth.uid() and p.role in ('editor','admin'))
      );
  end if;
end $;

-- Merchant offer permissions are limited to the owning approved merchant.
alter table public.news_perks enable row level security;
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='news_perks'
      and policyname='perk_merchant_owner_read_offers'
  ) then
    create policy perk_merchant_owner_read_offers on public.news_perks
      for select to authenticated using (
        merchant_id is not null and exists (
          select 1 from public.news_perk_merchants m
          where m.id = merchant_id and m.owner_user_id = auth.uid()
        )
      );
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='news_perks'
      and policyname='perk_merchant_owner_create_offer'
  ) then
    create policy perk_merchant_owner_create_offer on public.news_perks
      for insert to authenticated with check (
        status = 'paused' and featured = false and exists (
          select 1 from public.news_perk_merchants m
          where m.id = merchant_id and m.owner_user_id = auth.uid()
            and m.status = 'approved'
        )
      );
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='news_perks'
      and policyname='perk_merchant_owner_pause_offer'
  ) then
    create policy perk_merchant_owner_pause_offer on public.news_perks
      for update to authenticated using (
        exists (
          select 1 from public.news_perk_merchants m
          where m.id = merchant_id and m.owner_user_id = auth.uid()
            and m.status = 'approved'
        )
      ) with check (status = 'paused' and featured = false);
  end if;
end $$;

-- Atomic, one-use redemption. A row lock and unique claim_id prevent race duplicates.
create or replace function public.perk_merchant_redeem(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_claim_id uuid;
  v_claim_status text;
  v_merchant_id uuid;
  v_offer_status text;
  v_starts_on date;
  v_ends_on date;
  v_merchant_status text;
begin
  if v_uid is null then
    return jsonb_build_object('success', false, 'message', 'Sign in required.');
  end if;
  if coalesce(trim(p_code), '') = '' then
    return jsonb_build_object('success', false, 'message', 'Coupon code required.');
  end if;

  select c.id, c.status, p.merchant_id, p.status, p.starts_on, p.ends_on
    into v_claim_id, v_claim_status, v_merchant_id, v_offer_status, v_starts_on, v_ends_on
  from public.news_perk_claims c
  join public.news_perks p on p.id = c.perk_id
  where upper(c.code) = upper(trim(p_code))
  for update of c, p;

  if v_claim_id is null then
    return jsonb_build_object('success', false, 'message', 'Coupon not found.');
  end if;
  if v_claim_status = 'used' then
    return jsonb_build_object('success', false, 'message', 'Coupon already redeemed.');
  end if;
  if v_merchant_id is null then
    return jsonb_build_object('success', false, 'message', 'This offer is not registered to a merchant account.');
  end if;
  if v_offer_status <> 'published' then
    return jsonb_build_object('success', false, 'message', 'Offer is not currently redeemable.');
  end if;
  if v_starts_on is not null and v_starts_on > current_date then
    return jsonb_build_object('success', false, 'message', 'Offer has not started.');
  end if;
  if v_ends_on is not null and v_ends_on < current_date then
    return jsonb_build_object('success', false, 'message', 'Offer has expired.');
  end if;

  select status into v_merchant_status
  from public.news_perk_merchants
  where id = v_merchant_id and owner_user_id = v_uid
  for update;

  if v_merchant_status is distinct from 'approved' then
    return jsonb_build_object('success', false, 'message', 'You are not authorized to redeem this merchant coupon.');
  end if;

  insert into public.news_perk_redemption_log(claim_id, merchant_id, redeemed_by)
  values (v_claim_id, v_merchant_id, v_uid);

  update public.news_perk_claims
  set status = 'used'
  where id = v_claim_id and status <> 'used';

  if not found then
    raise exception 'Coupon was already redeemed.';
  end if;

  return jsonb_build_object('success', true, 'message', 'Coupon successfully redeemed.');
exception
  when unique_violation then
    return jsonb_build_object('success', false, 'message', 'Coupon already redeemed.');
end;
$$;

revoke all on function public.perk_merchant_redeem(text) from public;
grant execute on function public.perk_merchant_redeem(text) to authenticated;
