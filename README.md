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
