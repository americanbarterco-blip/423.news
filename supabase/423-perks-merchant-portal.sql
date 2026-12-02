-- 423 Perks Merchant Portal
-- Apply once in Supabase SQL Editor. This is additive and does not alter the
-- existing news_perks / news_perk_claims / coin reward system.

create extension if not exists pgcrypto;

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
  claim_code text not null unique,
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

create or replace function public.sync_perk_merchant_public_profile()
returns trigger language plpgsql security definer set search_path = public as $sync$
begin
  insert into public.perk_merchant_public_profiles(id,business_name,city,county,category,website,logo_url,is_public,updated_at)
  values(new.id,new.business_name,new.city,new.county,new.category,new.website,new.logo_url,new.status = 'active',now())
  on conflict (id) do update set business_name=excluded.business_name,city=excluded.city,county=excluded.county,
    category=excluded.category,website=excluded.website,logo_url=excluded.logo_url,is_public=excluded.is_public,updated_at=now();
  return new;
end; $sync$;
drop trigger if exists sync_perk_merchant_public_profile on public.perk_merchants;
create trigger sync_perk_merchant_public_profile after insert or update on public.perk_merchants
for each row execute function public.sync_perk_merchant_public_profile();

grant select,insert,update on public.perk_merchants to authenticated;
grant select on public.perk_merchant_offers to anon,authenticated;
grant insert,update on public.perk_merchant_offers to authenticated;
grant select on public.perk_merchant_claims to authenticated;
drop policy if exists "active merchant creates offers" on public.perk_merchant_offers;
create policy "active merchant creates offers" on public.perk_merchant_offers for insert to authenticated with check (status in ('draft','pending') and exists (select 1 from public.perk_merchants m where m.id = merchant_id and m.owner_user_id = auth.uid() and m.status = 'active'));
drop policy if exists "active merchant edits own offers" on public.perk_merchant_offers;
create policy "active merchant edits own offers" on public.perk_merchant_offers for update to authenticated using (exists (select 1 from public.perk_merchants m where m.id = merchant_id and m.owner_user_id = auth.uid() and m.status = 'active')) with check (status in ('draft','pending','paused') and exists (select 1 from public.perk_merchants m where m.id = merchant_id and m.owner_user_id = auth.uid() and m.status = 'active'));

drop policy if exists "merchant reads own coupon claims" on public.perk_merchant_claims;
create policy "merchant reads own coupon claims" on public.perk_merchant_claims for select to authenticated using (exists (select 1 from public.perk_merchants m where m.id = merchant_id and m.owner_user_id = auth.uid()));
drop policy if exists "customer reads own coupon claims" on public.perk_merchant_claims;
create policy "customer reads own coupon claims" on public.perk_merchant_claims for select to authenticated using (user_id = auth.uid());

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
create or replace function public.perk_merchant_claim(p_offer uuid)
returns table(claim_id uuid, claim_code text)
language plpgsql security definer set search_path = public, auth, extensions
as $$
declare v_offer public.perk_merchant_offers%rowtype; v_user uuid := auth.uid(); v_claim public.perk_merchant_claims%rowtype;
begin
  if v_user is null then raise exception 'Sign in to claim this offer'; end if;
  select * into v_offer from public.perk_merchant_offers where id = p_offer for update;
  if not found or v_offer.status <> 'published' or v_offer.starts_at > now() or v_offer.ends_at <= now() then raise exception 'This offer is not currently available'; end if;
  if v_offer.claim_limit is not null and v_offer.claims_count >= v_offer.claim_limit then raise exception 'This offer has reached its claim limit'; end if;
  select * into v_claim from public.perk_merchant_claims where offer_id = p_offer and user_id = v_user;
  if found then return query select v_claim.id,v_claim.claim_code; return; end if;
  insert into public.perk_merchant_claims(offer_id,merchant_id,user_id,claim_code)
  values (v_offer.id,v_offer.merchant_id,v_user,upper(substr(encode(gen_random_bytes(8),'hex'),1,12)))
  returning * into v_claim;
  update public.perk_merchant_offers set claims_count = claims_count + 1 where id = p_offer;
  return query select v_claim.id,v_claim.claim_code;
end; $$;

-- Merchant redemption is atomic and only succeeds for the merchant that owns the offer.
create or replace function public.perk_merchant_redeem(p_code text)
returns table(offer_title text, redeemed_at timestamptz)
language plpgsql security definer set search_path = public, auth
as $$
declare v_user uuid := auth.uid(); v_claim public.perk_merchant_claims%rowtype; v_title text;
begin
  if v_user is null then raise exception 'Sign in first'; end if;
  select c.* into v_claim
  from public.perk_merchant_claims c
  join public.perk_merchants m on m.id = c.merchant_id
  where upper(c.claim_code) = upper(trim(p_code)) and m.owner_user_id = v_user and m.status = 'active'
  for update of c;
  if not found then raise exception 'Coupon code not found for your business'; end if;
  if v_claim.status <> 'claimed' then raise exception 'This coupon has already been used or cancelled'; end if;
  update public.perk_merchant_claims set status = 'redeemed', redeemed_at = now(), redeemed_by = v_user where id = v_claim.id;
  select title into v_title from public.perk_merchant_offers where id = v_claim.offer_id;
  return query select v_title, now();
end; $$;

create or replace function public.perk_merchant_set_offer_status(p_offer uuid,p_status text)
returns void language plpgsql security definer set search_path = public, auth
as $$
begin
  if p_status not in ('paused','pending','draft') then raise exception 'Unsupported offer status'; end if;
  update public.perk_merchant_offers o set status = p_status, updated_at = now()
  where o.id = p_offer and exists (select 1 from public.perk_merchants m where m.id = o.merchant_id and m.owner_user_id = auth.uid() and m.status = 'active');
  if not found then raise exception 'Offer not found or merchant is not active'; end if;
end; $$;

grant select,insert,update on public.perk_merchant_offers to authenticated;
grant select on public.perk_merchant_claims to authenticated;
revoke all on function public.perk_merchant_claim(uuid) from public;
revoke all on function public.perk_merchant_redeem(text) from public;
revoke all on function public.perk_merchant_set_offer_status(uuid,text) from public;
grant execute on function public.perk_merchant_claim(uuid) to authenticated;
grant execute on function public.perk_merchant_redeem(text) to authenticated;
grant execute on function public.perk_merchant_set_offer_status(uuid,text) to authenticated;

-- Merchant approval is deliberately manual: after reviewing a registration,
-- an administrator changes perk_merchants.status to 'active' in the Supabase
-- dashboard. Offer publication is also an administrator moderation step:
-- change a reviewed offer's status to 'published'.
