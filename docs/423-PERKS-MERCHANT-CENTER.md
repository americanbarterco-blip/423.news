# 423 Perks Merchant Center

This feature adds a merchant workspace at /merchant-center.html and connects approved merchant offers to the existing #/perks marketplace and #/perks/wallet.

## Included

- Existing 423.news Supabase authentication (no second account system).
- Business registration with manual verification.
- Merchant dashboard and offer performance counts.
- Offer creation/editing, dates, category, discount type/value, terms, quantity limit and image upload.
- Draft/review/published/paused offer lifecycle.
- Merchant-side coupon redemption by unique code or a camera-scanned, 60-second single-use QR token.
- Redemption history and per-offer claim/redemption analytics.
- Customer coupon claims and wallet integration on the existing Perks page.
- Public directory profile table that exposes only business name, city, county and category; contact email/phone remain private.
- Row Level Security on merchant, offer, claim and storage records.

## Deploy

1. Apply supabase/423-perks-merchant-portal.sql in the Supabase SQL Editor for the existing 423.news project (kdiwehqtezlhecxsoysj).
2. Confirm the SQL completes successfully. It is additive: it does not replace the existing news_perks, news_perk_claims, coin, or member-account tables.
3. Deploy the main branch through the existing 423.news Cloudflare Pages/Workers Assets deployment.
4. Visit /merchant-center.html while signed in with a normal 423.news member account.
5. Submit a merchant registration. New merchants start as pending.
6. An administrator verifies the business, then activates it in Supabase:
   update public.perk_merchants set status = 'active' where id = '<merchant-uuid>';
7. The merchant can now submit offers. Each offer starts as pending for editorial review.
8. An administrator approves a reviewed offer:
   update public.perk_merchant_offers set status = 'published' where id = '<offer-uuid>';
9. Published offers appear in 423.news/#/perks; members claim them into #/perks/wallet. The merchant redeems the displayed code in Merchant Center.

## Review / moderation

- Merchant approval and offer publication are intentionally administrator-controlled.
- Merchants can create and edit offers, pause a published offer, and resubmit a paused offer for review. They cannot self-approve their business or publish their own offers.
- The database trigger prevents a merchant from changing their own verification status.
- Coupon claims are protected by RLS and private database triggers that enforce offer limits. Manual-code redemption is ownership-scoped; QR redemption validates a SHA-256 token hash, merchant ownership, offer dates and claim status in one transaction. Tokens expire after 60 seconds, are consumed once, and cannot be read through table APIs. Privileged trigger functions live in the non-exposed private schema.
- The public profile table is separate from private merchant contact information.

## Notes and limitations

- The portal uses the existing public Supabase anon key in browser code; no service-role key or payment secret is exposed.
- Image upload uses the public perk-merchant-images bucket with authenticated per-user upload paths and a 5 MB limit.
- Customer wallets generate a short-lived QR token on demand; merchant camera scanning uses the browser BarcodeDetector API when supported. Manual code entry remains the fallback.
- This first release is free-coupon redemption only. No paid voucher checkout, merchant billing, refunds, or Stripe commission flow is enabled.
- Analytics are all-time totals from the claims and redemptions recorded in this merchant-offer subsystem. They are not GA or ad attribution metrics.
- The database migration must be applied before the merchant portal can register businesses or load offers.
