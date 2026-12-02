-- 423 Perks Merchant Portal
-- Apply once in Supabase SQL Editor. This is additive and does not alter the
-- existing news_perks / news_perk_claims / coin reward system.

create extension if not exists pgcrypto;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists public.perk_merchants (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null unique references auth.users(id) on delete cascade,
  business_name text not null check (char_length(business_name) between 2 and 120),
  contact_name text not null,
  email text not null,
  phone text,
  website text,
  category text not null,
  county text not null,
  city text not null,
  address text,
  description text,
  logo_url text,
  status text not null default 'pending' check (status in ('pending','active','rejected','suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.perk_merchant_offers (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.perk_merchants(id) on delete cascade,
  title text not null check (char_length(title) between 4 and 120),
  description text not null check (char_length(description) between 5 and 1200),
  category text not null,
  offer_type text not null default 'percent' check (offer_type in ('percent','amount','bogo','fixed_price','free_item','custom')),
  discount_value numeric(10,2),
  terms text,
  image_url text,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  claim_limit integer check (claim_limit is null or claim_limit > 0),
  claims_count integer not null default 0,
  status text not null default 'pending' check (status in ('draft','pending','published','paused','rejected','expired')),
  featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint perk_offer_dates check (ends_at > starts_at)
);

create table if not exists public.perk_merchant_claims (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.perk_merchant_offers(id) on delete cascade,
  merchant_id uuid not null references public.perk_merchants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  claim_code text not null unique default upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),
  status text not null default 'claimed' check (status in ('claimed','redeemed','expired','cancelled')),
  claimed_at timestamptz not null default now(),
  redeemed_at timestamptz,
  redeemed_by uuid references auth.users(id),
  unique (offer_id,user_id)
);

create index if not exists perk_offers_merchant_status_idx on public.perk_merchant_offers(merchant_id,status,created_at desc);
create index if not exists perk_claims_merchant_date_idx on public.perk_merchant_claims(merchant_id,claimed_at desc);
create index if not exists perk_claims_code_idx on public.perk_merchant_claims(claim_code);

-- Prevent merchants from changing their own verification state.
create or replace function public.guard_perk_merchant_status()
returns trigger language plpgsql set search_path = public, auth as $guard$
begin
  if auth.uid() = old.owner_user_id and new.status is distinct from old.status then
    raise exception 'Merchant verification status is managed by 423.news administrators';
  end if;
  return new;
end; $guard$;
drop trigger if exists guard_perk_merchant_status on public.perk_merchants;
create trigger guard_perk_merchant_status before update on public.perk_merchants
for each row execute function public.guard_perk_merchant_status();

alter table public.perk_merchants enable row level security;
alter table public.perk_merchant_offers enable row level security;
alter table public.perk_merchant_claims enable row level security;

drop policy if exists "merchant reads own profile" on public.perk_merchants;
create policy "merchant reads own profile" on public.perk_merchants for select to authenticated using (owner_user_id = auth.uid());
drop policy if exists "merchant registers own profile" on public.perk_merchants;
create policy "merchant registers own profile" on public.perk_merchants for insert to authenticated with check (owner_user_id = auth.uid() and status = 'pending');
drop policy if exists "merchant updates own profile" on public.perk_merchants;
create policy "merchant updates own profile" on public.perk_merchants for update to authenticated using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid() and status in ('pending','active'));

drop policy if exists "merchant reads own offers" on public.perk_merchant_offers;
create policy "merchant reads own offers" on public.perk_merchant_offers for select to authenticated using (exists (select 1 from public.perk_merchants m where m.id = merchant_id and m.owner_user_id = auth.uid()));
drop policy if exists "public reads published merchant offers" on public.perk_merchant_offers;
create policy "public reads published merchant offers" on public.perk_merchant_offers for select to anon, authenticated using (status = 'published' and starts_at <= now() and ends_at > now());
drop policy if exists "customer reads previously claimed offer details" on public.perk_merchant_offers;
create policy "customer reads previously claimed offer details" on public.perk_merchant_offers for select to authenticated
using (exists (select 1 from public.perk_merchant_claims c where c.offer_id = id and c.user_id = auth.uid()));
-- Publish only deliberately selected business-directory fields. Contact details stay private.
create table if not exists public.perk_merchant_public_profiles (
  id uuid primary key references public.perk_merchants(id) on delete cascade,
  business_name text not null,
  city text not null,
  county text not null,
  category text not null,
  website text,
  logo_url text,
  is_public boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.perk_merchant_public_profiles enable row level security;
drop policy if exists "public reads approved merchant directory fields" on public.perk_merchant_public_profiles;
create policy "public reads approved merchant directory fields" on public.perk_merchant_public_profiles for select to anon, authenticated using (is_public = true);
grant select on public.perk_merchant_public_profiles to anon, authenticated;

create or replace function private.sync_perk_merchant_public_profile()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $sync$
begin
  insert into public.perk_merchant_public_profiles(id,business_name,city,county,category,website,logo_url,is_public,updated_at)
  values(new.id,new.business_name,new.city,new.county,new.category,new.website,new.logo_url,new.status = 'active',now())
  on conflict (id) do update set business_name=excluded.business_name,city=excluded.city,county=excluded.county,
    category=excluded.category,website=excluded.website,logo_url=excluded.logo_url,is_public=excluded.is_public,updated_at=now();
  return new;
end; $sync$;
drop trigger if exists sync_perk_merchant_public_profile on public.perk_merchants;
create trigger sync_perk_merchant_public_profile after insert or update on public.perk_merchants
for each row execute function private.sync_perk_merchant_public_profile();
revoke all on function private.sync_perk_merchant_public_profile() from public, anon, authenticated;

grant select,insert,update on public.perk_merchants to authenticated;
grant select on public.perk_merchant_offers to anon,authenticated;
revoke insert,update on public.perk_merchant_offers from authenticated;
grant insert (merchant_id,title,description,category,offer_type,discount_value,terms,image_url,starts_at,ends_at,claim_limit,status) on public.perk_merchant_offers to authenticated;
grant update (title,description,category,offer_type,discount_value,terms,image_url,starts_at,ends_at,claim_limit,status,updated_at) on public.perk_merchant_offers to authenticated;
grant select on public.perk_merchant_claims to authenticated;
revoke insert,update on public.perk_merchant_claims from authenticated;
grant insert (offer_id,user_id) on public.perk_merchant_claims to authenticated;
revoke update on public.perk_merchant_claims from authenticated;
grant update (status,redeemed_at,redeemed_by) on public.perk_merchant_claims to authenticated;
drop policy if exists "active merchant creates offers" on public.perk_merchant_offers;
create policy "active merchant creates offers" on public.perk_merchant_offers for insert to authenticated with check (status in ('draft','pending') and exists (select 1 from public.perk_merchants m where m.id = merchant_id and m.owner_user_id = auth.uid() and m.status = 'active'));
drop policy if exists "active merchant edits own offers" on public.perk_merchant_offers;
create policy "active merchant edits own offers" on public.perk_merchant_offers for update to authenticated using (exists (select 1 from public.perk_merchants m where m.id = merchant_id and m.owner_user_id = auth.uid() and m.status = 'active')) with check (status in ('draft','pending','paused') and exists (select 1 from public.perk_merchants m where m.id = merchant_id and m.owner_user_id = auth.uid() and m.status = 'active'));

drop policy if exists "merchant reads own coupon claims" on public.perk_merchant_claims;
create policy "merchant reads own coupon claims" on public.perk_merchant_claims for select to authenticated using (exists (select 1 from public.perk_merchants m where m.id = merchant_id and m.owner_user_id = auth.uid()));
drop policy if exists "customer reads own coupon claims" on public.perk_merchant_claims;
create policy "customer reads own coupon claims" on public.perk_merchant_claims for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "customer claims approved merchant offers" on public.perk_merchant_claims;
create policy "customer claims approved merchant offers" on public.perk_merchant_claims for insert to authenticated
with check (user_id = (select auth.uid()) and exists (
  select 1 from public.perk_merchant_offers o
  join public.perk_merchant_public_profiles p on p.id = o.merchant_id
  where o.id = offer_id and o.status = 'published' and o.starts_at <= now() and o.ends_at > now() and p.is_public = true
));
drop policy if exists "merchant redeems own claimed coupons" on public.perk_merchant_claims;
create policy "merchant redeems own claimed coupons" on public.perk_merchant_claims for update to authenticated
using (status = 'claimed' and exists (select 1 from public.perk_merchants m where m.id = merchant_id and m.owner_user_id = (select auth.uid()) and m.status = 'active'))
with check (status = 'redeemed' and redeemed_by = (select auth.uid()) and exists (select 1 from public.perk_merchants m where m.id = merchant_id and m.owner_user_id = (select auth.uid()) and m.status = 'active'));

-- Storage is public-read for offer images; only authenticated merchants can upload
-- into their own UUID folder. The bucket and policies are safe to re-run.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('perk-merchant-images','perk-merchant-images',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "merchant image upload to own folder" on storage.objects;
create policy "merchant image upload to own folder" on storage.objects for insert to authenticated
with check (bucket_id = 'perk-merchant-images' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "merchant image update own folder" on storage.objects;
create policy "merchant image update own folder" on storage.objects for update to authenticated
using (bucket_id = 'perk-merchant-images' and (storage.foldername(name))[1] = auth.uid()::text)
with check (bucket_id = 'perk-merchant-images' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "public reads perk merchant images" on storage.objects;
create policy "public reads perk merchant images" on storage.objects for select to anon, authenticated using (bucket_id = 'perk-merchant-images');

-- Customers claim offers through the wallet; one claim per customer per offer.
-- Private trigger functions provide atomic claim limits without exposing SECURITY DEFINER RPCs.
create or replace function private.prepare_perk_merchant_claim()
returns trigger language plpgsql security definer set search_path = pg_catalog, public, auth, extensions as $prepare$
declare v_offer public.perk_merchant_offers%rowtype;
begin
  if new.user_id is distinct from auth.uid() then raise exception 'You can only claim offers for your own account'; end if;
  select * into v_offer from public.perk_merchant_offers where id = new.offer_id;
  if not found or v_offer.status <> 'published' or v_offer.starts_at > now() or v_offer.ends_at <= now() then
    raise exception 'This offer is not currently available';
  end if;
  if not exists (select 1 from public.perk_merchant_public_profiles p where p.id = v_offer.merchant_id and p.is_public = true) then
    raise exception 'This merchant offer is not available';
  end if;
  new.merchant_id := v_offer.merchant_id;
  if new.claim_code is null or new.claim_code = '' then
    new.claim_code := upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
  end if;
  return new;
end; $prepare$;
revoke all on function private.prepare_perk_merchant_claim() from public, anon, authenticated;
drop trigger if exists prepare_perk_merchant_claim on public.perk_merchant_claims;
create trigger prepare_perk_merchant_claim before insert on public.perk_merchant_claims
for each row execute function private.prepare_perk_merchant_claim();

create or replace function private.increment_perk_merchant_claim_count()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $count$
declare v_offer public.perk_merchant_offers%rowtype;
begin
  select * into v_offer from public.perk_merchant_offers where id = new.offer_id for update;
  if not found or v_offer.status <> 'published' or v_offer.ends_at <= now() then
    raise exception 'This offer is no longer available';
  end if;
  if v_offer.claim_limit is not null and v_offer.claims_count >= v_offer.claim_limit then
    raise exception 'This offer has reached its claim limit';
  end if;
  update public.perk_merchant_offers set claims_count = claims_count + 1 where id = new.offer_id;
  return new;
end; $count$;
revoke all on function private.increment_perk_merchant_claim_count() from public, anon, authenticated;
drop trigger if exists increment_perk_merchant_claim_count on public.perk_merchant_claims;
create trigger increment_perk_merchant_claim_count after insert on public.perk_merchant_claims
for each row execute function private.increment_perk_merchant_claim_count();

grant select,insert,update on public.perk_merchant_offers to authenticated;
grant select on public.perk_merchant_claims to authenticated;
-- Merchant approval is deliberately manual: after reviewing a registration,
-- an administrator changes perk_merchants.status to 'active' in the Supabase
-- dashboard. Offer publication is also an administrator moderation step:
-- change a reviewed offer's status to 'published'.
