# 423 Arcade shared access and Pocket Wallet — implementation notes

## Shared timed-play schedule
The shared controller is `arcade-access.js`. It applies one browser-wide schedule across all game pages:

1. 5 minutes
2. 10 minutes
3. 5 minutes
4. 10 minutes
5. 15 minutes
6. Repeat from 5 minutes

The timer counts while a game page is visible and active. It is stored across game navigation and uses a short browser-tab lease to avoid two tabs decrementing the same allowance at once. Game pages receive `423:arcade-pause` and `423:arcade-resume` events at ad breaks. The controller does not fake ad completion.

## Ad provider contract — required before production activation
The controller expects:

```js
window.ArcadeAds.showInterstitial({ placement: "arcade-play-break", sequence: 5 })
  // Promise<{ completed: true }>
```

The ad provider must resolve `completed: true` only after a real, verified ad completion. The existing `ads.js` file supplies ordinary page display ads; it is not a rewarded/interstitial completion verifier and must not be treated as one. Until the provider is connected, the game correctly remains paused at a scheduled break rather than fabricating a completed view.

Ad-free entitlement can be supplied by a future authenticated membership adapter:

```js
window.ArcadeMembership.isAdFree() // boolean, server-verified
```

Do not trust a browser-only flag for paid access.

## Pocket Wallet requirements
The Pocket Wallet is deliberately not stored in localStorage and is not represented by a client-side coin counter. A production wallet needs an authenticated, server-authoritative ledger and idempotent transactions. Required rules:

- Keep Pocket balance separate from each machine's in-play balance.
- Bonus grants are deposited to Pocket by default.
- Pocket is spent/used before any bonus can be routed into a machine's in-play balance.
- Moving Pocket coins into a machine requires one verified ad redemption shared across all coin machines (not one redemption per machine).
- Never let a browser call directly mint coins, set balances, or assert an ad was watched.
- Every deposit, transfer, spend, reversal, and redemption must be an append-only ledger event with an idempotency key.
- No cash redemption or real-money value is implied by virtual coin balances.

## Repository scope / remaining integration
At the time this branch was audited, the branch contains the hub, Chess, Chess Masterclass, and Apex Society Wildlands. The hub still references several coin-machine HTML files that are absent from this branch. The shared timer is wired into the existing game pages and hub; Pocket transactions cannot be wired to absent machine files or made production-secure until the coin-machine sources, authenticated player identity, wallet database migration, and verified ad provider are connected.

## Production checklist
1. Configure and test a real interstitial/rewarded ad provider and its server-side completion verification.
2. Add the authenticated wallet ledger and server endpoints; test replay, duplicate requests, cross-machine redemption, and balance invariants.
3. Connect each coin machine to the shared Pocket API and pause/resume events.
4. Connect server-verified Arcade Club entitlement.
5. Run end-to-end mobile and desktop tests before deploying to the live site.
