# 423 Perks Merchant Center

The merchant workspace is part of the existing 423.news application at:

- Public offers: #/perks
- Merchant Center: #/perks/merchant
- Customer wallet: #/perks/wallet

## Merchant workflow

1. A business owner signs in with an existing 423.news member account.
2. The owner opens 423 Perks and selects Merchant Center.
3. The owner submits business name, contact details, category, county/service area, city, address, website and description.
4. An editor/admin reviews and approves the registration.
5. The approved merchant creates an offer, sets its dates and claim limit, adds terms, and uploads an offer image.
6. New offers are stored as paused and remain hidden until an editor approves and publishes them.
7. Merchants can pause published offers. Paused offers can be edited and returned for editorial review.
8. Customers claim offers into My Perks. Merchant coupons show a secure QR action in the wallet.
9. The customer generates a single-use QR token that expires after 60 seconds. The merchant scans it or enters the token manually.
10. The server validates the token, claim, offer dates/status and merchant ownership, then records the redemption once.

## Merchant analytics

The dashboard reports:
- Total and published offers.
- Offers awaiting editorial review.
- Total claims.
- Total redemptions and redemption rate.
- Per-offer claims, redemptions and redemption rate.
- The latest 20 redemption events.

Counts are sourced from the merchant offer claims and redemption records, not from Google Analytics.

## Deployment

1. Apply supabase/migrations/202612020001_423_perks_merchant_portal.sql in the Supabase SQL Editor for the project already used by 423.news.
2. Confirm the migration completes without errors. It adds merchant and redemption tables/columns and does not replace existing member accounts, perks or claims.
3. Deploy the main branch using the existing 423.news Cloudflare deployment workflow.
4. Open 423.news/#/perks and choose Merchant Center.
5. Approve merchant applications in the Merchant Center review view using an editor/admin account.
6. Publish submitted offers through the existing editorial/admin controls after reviewing the offer and its terms.

## Security and operational notes

- Merchant accounts cannot approve themselves; approval is restricted to existing editor/admin roles in news_profiles.
- Merchant offers are created in a paused state. Merchants cannot feature or self-publish offers.
- Offer ownership and claim/redemption counters are protected by RLS and a database guard trigger.
- QR tokens are short-lived, single-use, and validated server-side. The raw token table has RLS enabled and no direct client read policy.
- The redemption RPCs check auth.uid(), the customer claim, offer state/dates and merchant ownership. Execute permission is granted to authenticated users only.
- The camera scanner uses the browser BarcodeDetector API when supported. If the browser does not support it, the merchant can paste the customer's current short-lived QR token.
- Offer images use the existing 423.news news-media upload flow with the current image size/type validation.
- Paid voucher checkout, refunds, merchant billing and commission processing are not included in this release.
