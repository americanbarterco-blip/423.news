# 423 Arcade shared timed play

## Shared session schedule

The single timer is controlled by `arcade/index.html` and applies across every game launched from the Arcade shell:

1. 5 minutes of free play
2. Verified rewarded-ad break
3. 10 minutes of free play
4. Verified rewarded-ad break
5. Repeat from the 5-minute session

The timer state is retained in the same browser. Switching between games does not reset the remaining time. Returning to the library pauses the timer; launching another game resumes the saved segment.

## Games covered

All eight individual game pages load `/arcade-session-bridge.js`:

- `arcade/games/chess.html`
- `arcade/games/chess-masterclass.html`
- `arcade/games/apex-society-wildlands.html`
- `arcade/games/game-mr-green.html`
- `arcade/games/game-trumps-quarters.html`
- `arcade/games/game-quarter-shoveler.html`
- `arcade/games/game-atv-deer-dodge.html`
- `arcade/games/game-apex-society-hunt.html`

The bridge pauses game loops through the shared `423:arcade-pause` / `423:arcade-resume` events and displays a pause layer during ad breaks. Opening a game page directly redirects into the Arcade shell so it cannot bypass the shared timer. The former Pocket Wallet and machine-credit flow has been removed from the active game pages and launcher; these games are free-play / score-based.

## Rewarded ad configuration still required

In `arcade/index.html`, set `AD_UNIT` to the approved Google Ad Manager rewarded ad-unit path. It is intentionally blank until the publisher supplies the real unit. Until configured, the game remains paused at the break and the UI reports that rewarded ads are not connected. No ad completion is simulated.

A standard display ad is not proof of rewarded-ad completion and must not unlock timed play.

## Ad-free membership

The 423 Arcade Ad-Free membership is displayed as the planned way to remove timed ad breaks across all games. Checkout remains disabled because durable, server-verified subscription entitlements are not connected. Do not bypass the timer using a client-side membership flag.

## Production requirements

The current shared timer is a browser-side prototype. Before production:

1. Configure the real rewarded ad unit and verify grant, close, timeout, and no-fill behavior.
2. Move session state and access enforcement to an authenticated server if timer tampering or cross-device continuity must be prevented.
3. Connect Stripe webhook events to durable membership entitlements before enabling ad-free access.
4. Test game switching, reloads, multiple tabs, direct game URLs, ad closure, and mobile browsers.
5. Run a full gameplay regression test for every game before deployment.
