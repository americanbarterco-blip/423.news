# 423 Arcade shared ads, timed play, and Pocket

## Shared timed-play controller

The single controller lives in `arcade/index.html`, the parent Arcade shell that launches games in its iframe. It applies one shared sequence across games:

1. 5 minutes
2. 10 minutes
3. 5 minutes
4. 10 minutes
5. 15 minutes
6. Repeat from 5 minutes

The timer counts only while a game is open and the Arcade page is visible. Returning to the library pauses the timer without resetting the current segment. Launching another game resumes the same remaining allowance. The timer state is shared across the Arcade shell on the same browser.

At the end of each segment, the game is blocked by an ad-break overlay. A session advances only after Google Ad Manager reports a rewarded ad grant and the ad closes. No fake "ad watched" action is accepted.

## Ad provider configuration still required

In `arcade/index.html`, set `REWARDED_AD_UNIT` to the approved Google Ad Manager rewarded ad-unit path. It is intentionally blank until the publisher supplies the real unit. Until configured, the system clearly reports that ads are not connected and does not pretend a view completed.

The existing standard display-ad loader in `ads.js` is not a rewarded-ad completion signal and must not be used to unlock timed play or Pocket transfers.

## Pocket Wallet behavior

The Arcade shell currently provides a browser-local prototype balance using `localStorage`:

- Ad coin bonuses are deposited into Pocket, not sent directly into a machine.
- Game bonus messages (`bdfmBonus`) are routed into Pocket.
- Pocket is separate from machine in-play coins.
- Redeeming Pocket requires one rewarded ad for the entire transfer, then sends the amount to the currently open supported coin machine.
- Pocket is deducted only after the machine acknowledges that the amount was safely added.
- The same redemption ID is used for idempotency by the machine bridge.

**This prototype is not an account-backed or tamper-resistant wallet.** Browser storage can be cleared or edited and does not sync across devices. Do not use it for cash-equivalent credits, paid balances, or prizes. A production launch needs an authenticated server-side ledger, RLS/security review, idempotent server transactions, and server-verified ad callbacks.

## Coin-machine integration contract

The currently audited `games-development` branch does not contain the old coin-machine HTML pages (Mr. Green, Trump's Quarters, Quarter Shoveler, ATV Deer Dodge, or Apex Society Deer Hunt). Those links are marked as rebuild pending rather than left pointing to 404s.

When each coin machine is restored, include `/arcade-pocket-bridge.js` after defining:

```js
window.ArcadeMachine = {
  addCoins(amount, redeemId) {
    // Add the amount to this machine's in-play balance.
    // Return true only after the machine has accepted the transaction.
    return true;
  },
  pause() { /* stop the game loop */ },
  resume() { /* resume the game loop */ }
};
```

Use `window.ArcadePocket.depositBonus(amount)` for every game bonus. Do not write bonus coins directly into the machine's in-play balance. Use `window.ArcadePocket.requestAdBonus()` to request the shared rewarded-ad flow. The parent sends `bdfmPocketRedeem` only after a verified ad has been granted and closed; the bridge sends an acknowledgement only after `ArcadeMachine.addCoins` succeeds.

The machine must persist/deduplicate `redeemId` alongside its own balance transaction before returning success. The included bridge has a browser-side dedupe guard for the prototype, but production idempotency must be server-side.

## Membership

Ad-free access is not yet enabled. The existing Arcade Club checkout/webhook does not currently persist verified subscription entitlements. Do not bypass the timer based on a client-side membership flag. Connect a server-verified entitlement check before offering ad-free access.

## Production checklist

1. Configure the Google Ad Manager rewarded ad unit and test grant/close/timeout behavior.
2. Restore the coin-machine files and integrate the Pocket bridge.
3. Replace localStorage Pocket with authenticated server-side ledger endpoints and migrations.
4. Verify ad-completion callbacks server-side before issuing wallet credits or redemption authorization.
5. Connect Stripe webhook events to durable membership entitlements before enabling ad-free play.
6. Test duplicate messages, reloads, multiple tabs, switching games, ad closure, and mobile browsers before deploying live.
