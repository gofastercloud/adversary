# Local development and testing

Local development has three tiers. Start at tier 1 and only move down when you need to test the DynamoDB storage path.

| Tier | Command | Backing store | Needs |
|---|---|---|---|
| 1. In-process | `npm run dev` | in-memory (resets on restart) | Node 22 |
| 2. DynamoDB emulator | `docker compose up -d dynamodb && npm run local:table && npm run dev:ddb` | DynamoDB Local | Docker |
| 3. Floci emulator | `docker compose --profile floci up -d floci` then `npm run dev:floci` | Floci (MIT, no auth token) | Docker |

`npm run dev` builds the SPA, serves it on `http://localhost:5173`, and mounts the local API handlers under `/api` via `api/local.mjs`, so leaderboard, daily challenge, and profile sync work locally with no external accounts.

Production splits across two static subdomains with no backend API:

- Playable game on Cloudflare Pages: `https://adversary-game.davebarton.cc` (project `adversary` / `https://adversary-9gp.pages.dev`) serves the static SPA built with `API_BASE=off npm run build` into `dist/web/` (`apiBase: null`, security headers in `dist/web/_headers`).
- Showcase site on GitHub Pages: `https://adversary.davebarton.cc` serves the static showcase site built by `npm run build:pages` into `dist/pages/` (see [PAGES.md](PAGES.md)).

## Which local database tool?

LocalStack Community started requiring an auth token in 2026, so this project does not depend on it. Floci is an MIT-licensed emulator that needs no token; for DynamoDB alone, DynamoDB Local or Dynalite (pure Node, no Docker) is enough. The test suite uses Dynalite so the DynamoDB code path runs in CI with nothing extra installed.

Caveat: the Docker flows (`docker-compose.yml`, Floci) were not executed in the authoring sandbox because it had no Docker daemon. The table schema is defined and created by `scripts/lib/local-table.mjs`, which is exercised by the Dynalite test (`test/dynamo.test.mjs`).

## Test suite

```bash
npm test                 # engine rules, determinism, replay verification, API, DynamoDB (Dynalite), every pack's full run and TTX
npm run validate         # content + references offline
npm run icons            # every icon name used by UI and content exists in web/icons
npm run links            # network: checks every authoritative link (run weekly; some sites block bots)
npm run sim              # balance: bot win rates per doctrine and adversary
```

## Debugging a battle

`window.__adv` is exposed in dev builds for the screenshot harness (`scripts/shot.mjs`, `scripts/scene-*.mjs`), and `scripts/trace.mjs` prints an event trace for a seed. Because the engine is deterministic, a bug report is just a seed and an action log.

## UI end-to-end bot

Run `npm run dev` in one terminal and `npm run e2e` in another. The bot (`scripts/e2e.mjs`, Playwright with bundled Chromium) plays the tutorial and full runs through real clicks at 1440×900, 1024×768, and 390×844. It fails on console errors, uncaught exceptions, failed requests, horizontal overflow, the End-turn button leaving the viewport, and screens it cannot exit. Screenshots of stuck states and results land in `lab/out/e2e/`. For engine-level balance and fuzzing, see [PLAYTEST_LAB.md](PLAYTEST_LAB.md).
