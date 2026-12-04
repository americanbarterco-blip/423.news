# Seraphina Psychic Reading Deployment

## Included

- `horoscopes.html` adds a Psychic Parlor with one-card insight, a three-card Past / Present / Possibility spread, yes/no reflection, dream reflection, love and connection, career and purpose, and free-form questions.
- `supabase/functions/seraphina-reading/index.ts` is a dedicated public-facing Edge Function. It has no database client, no Claudia session, no memory access, no admin tools, and does not persist visitor questions.
- Tarot cards are drawn server-side with Web Crypto. The AI interprets the selected cards and the optional daily horoscope context.

## Required existing secrets

The function reuses the existing Supabase Edge Function secrets when present:

- `OPENAI_API_KEY` (primary; GPT-4.1 mini)
- `GEMINI_API_KEY` or `GOOGLE_API_KEY` (fallback; Gemini 2.5 Flash)
- `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` (fallback; GLM-4.7-Flash)

No new provider key is required if these secrets are already configured for the Supabase project. Secrets remain server-side.

## Deploy

After merging the PR, deploy the function to the existing project:

```sh
supabase functions deploy seraphina-reading --project-ref kdiwehqtezlhecxsoysj
```

Keep JWT verification enabled. The browser sends the existing public anon JWT as the function's bearer token; no service-role key is used in the browser.

## Verify

1. Open `https://423.news/horoscopes.html`.
2. Confirm the daily edition still loads first.
3. Open Psychic readings and test each spread plus a free-form question.
4. Confirm the function returns a provider name and a reading.
5. Test an invalid mode and a burst of requests; invalid input should be rejected and the basic per-isolate throttle should return HTTP 429 after eight requests per minute from the same IP.
6. Confirm the Supabase function logs show no user question persistence and no provider secret leakage.

## Important limitations

The initial throttle is per Edge Function isolate, not a globally coordinated quota. For stronger abuse protection, add a shared rate-limit store or gateway-level limits before promoting high-volume usage. The current birth chart is passed only as a short placement summary; full synastry and ephemeris-derived predictions are not claimed. Astrology and tarot content is for entertainment and reflection, not guaranteed prediction or professional advice.
