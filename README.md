# Pixel Serpent

An offline-first retro arcade Snake game from ShadowSpark Technologies. Features include classic wrap gameplay, deterministic daily challenges, local leaderboards, achievements, streaks, replays, installable PWA support, and optional experimental AI labs.

## Local development

Requires a compatible Node.js runtime.

```sh
npm ci
npm run dev
```

For optional Gemini-backed functionality, set `GEMINI_API_KEY` using a local environment file (see `.env.example`). Never commit a real key.

```sh
npm run lint
npm run build
```

The production backend and AI functionality require a server runtime; static hosting alone does not provide these endpoints. Cloud deployment, authentication, abuse controls and billing limits must be validated before exposing the AI endpoints.

Source imported from the provided Pixel Serpent archive. Private AI Studio work artifacts and generated development outputs are excluded. No open-source license has yet been selected.

## Optional OpenAI Ads conversion measurement

The browser-only integration is disabled when `VITE_OPENAI_ADS_PIXEL_ID` is blank.
Create a Pixel in OpenAI Ads Manager → Conversions and place its public ID
in the local or deployment build environment, then rebuild. Do not use an API
key for this setting. No CAPI credentials, infrastructure or server calls are
required for this integration.

Players can opt in through **Game Privacy** on the landing page or **About →
Privacy** in the game. Consent defaults to off and is stored locally; removing
consent stops future measurement. The SDK is loaded only after consent and
while online, and hash-bearing (including shared replay) URLs are excluded
from application-initiated measurement. Offline play does not depend on it.

The only event is `page_viewed` (one per eligible document, after consent),
using the documented contents shape without monetary values or manual user data,
and `opt_out: true` for future user-level personalization. This is an ad
measurement event, not a paid sale. Ads Manager's automatic advanced matching
should remain disabled for this privacy-minimizing setup. No in-game score,
replay or customer identifiers are passed through this integration.

Local tests (Node 24+, no network or dependencies needed):

```sh
node --test tests/openaiAds.test.mjs
```

Before deployment: review the privacy disclosures and consent requirements,
test the configured Pixel in Ads Manager and browser developer tools on an
isolated test build, verify exactly one event after opt-in and none after
revocation, and confirm a no-ID build and offline gameplay remain unchanged.
If a Content Security Policy is introduced, allow only the documented Pixel
script/connect/image origins as needed.

Official docs:
- https://developers.openai.com/ads/measurement-pixel
- https://developers.openai.com/ads/supported-events
