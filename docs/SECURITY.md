# Security model of the game itself

ADVERSARY's playable game is a client-side training SPA hosted as a static site on Cloudflare Pages (`https://adversary-game.davebarton.cc`, project `adversary` / `https://adversary-9gp.pages.dev`), paired with a separate static showcase site on GitHub Pages (`https://adversary.davebarton.cc`, built by `npm run build:pages` into `dist/pages/`; see [PAGES.md](PAGES.md)). The goal is
to be a good example: minimal attack surface, no secrets, strict CSP, and zero backend compute in production. This page sets out
what is protected, what is not, and how the optional local API handlers behave during development and testing.

## Assets and trust boundaries

| Asset | Where | Protection |
|---|---|---|
| Playable game SPA | Cloudflare Pages (`dist/web/`) | Served over HTTPS with edge headers defined in `dist/web/_headers`: strict CSP (`default-src 'self'`, `frame-ancestors 'none'`), `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and immutable caching on `/assets/*`. |
| Showcase site | GitHub Pages (`dist/pages/`) | Static landing and documentation pages (`https://adversary.davebarton.cc`) built by `npm run build:pages`; holds no gameplay state or API client (see [PAGES.md](PAGES.md)). |
| Client state | Browser `localStorage` | Progress, settings and profile state remain in the player's browser. In static production (`apiBase: null`), no gameplay or profile data is sent to a backend. |
| Secrets | none | The app holds no API keys or credentials. Fonts, icons and data are self-hosted. |
| Local/test API | `api/` (dev & tests only) | Not deployed in production. When exercised via `npm run dev` or `npm test`, scores are **recomputed server-side** by replaying the action log (422/409/400 on invalid logs), player identity uses trust-on-first-use (`Authorization: Bearer <id>.<secret>`, sha256 timing-safe compare — not authentication), and profile JSON is schema-sanitised (64 KB cap, markup stripped from handles). |

## Abuse and cost controls

- **Zero backend cost surface**: the Cloudflare Pages game build (`API_BASE=off npm run build`) sets `apiBase: null`, so there is no server-side API, replay worker, or database exposed on `adversary-game.davebarton.cc` (`adversary-9gp.pages.dev`). A flood of traffic cannot trigger compute or database billing.
- **Edge protection**: Cloudflare Pages serves static files through Cloudflare's global edge with built-in DDoS mitigation on the free tier.
- **Local/test API safeguards**: the optional `api/` handlers enforce request body caps (320 KB run, 64 KB profile, 9,000 actions) and per-player rate limits (6 submissions/minute, 120/day).

## Transport and deployment security

- Cloudflare Pages enforces HTTPS for `adversary-game.davebarton.cc` and `adversary-9gp.pages.dev`, automatically managing TLS certificates for custom domains.
- Security headers live in `dist/web/_headers` so strict CSP (`default-src 'self'`, `frame-ancestors 'none'`), `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer` are applied consistently at the edge.

## Supply chain (the irony is intended)

The game teaches supply-chain defence, so it follows it: all npm packages are `devDependencies` (used for building, testing, and
local DynamoDB emulation), the browser app is bundled by esbuild with self-hosted fonts, icons and data, and installs use `npm ci`
with `package-lock.json`. Run `npm audit` on demand, and pin GitHub Actions to commit SHAs if you copy workflows into a fork.

## Content integrity

Content (cards, scenarios, MITRE data) is compiled into static JSON assets in `dist/web/` with a content hash in
`content/manifest.json`. Reference links are validated offline by `npm run validate` and online by `npm run links`. When running
the local API handlers during development or tests, the content fingerprint is checked on every run submission.

## Privacy

Telemetry: none. Client progress is stored in browser `localStorage` only; in Cloudflare Pages production (`apiBase: null`), no
gameplay or profile data leaves the browser. Standard edge HTTP logs are governed by Cloudflare's platform retention and privacy
controls (and GitHub Pages for `adversary.davebarton.cc`) rather than an application backend.

## What is out of scope

Hosted multi-player leaderboards in the static Cloudflare Pages deployment, account authentication or recovery, and client-side
anti-cheat on an offline browser app.
