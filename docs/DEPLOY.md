# Deploying ADVERSARY

ADVERSARY runs across two static subdomains with no backend compute or database cost:

- Showcase site on GitHub Pages at `https://adversary.davebarton.cc`: static landing and documentation site built by `npm run build:pages` into `dist/pages/` (see [PAGES.md](PAGES.md)).
- Playable game on Cloudflare Pages at `https://adversary-game.davebarton.cc` (Cloudflare Pages project `adversary` / `https://adversary-9gp.pages.dev`): offline-capable SPA built with `API_BASE=off npm run build` into `dist/web/`.

## Playable game on Cloudflare Pages

| Setting | Value |
|---|---|
| Project name | `adversary` |
| Custom domain | `https://adversary-game.davebarton.cc` |
| Pages domain | `https://adversary-9gp.pages.dev` |
| Production branch | `main` |
| Build command | `API_BASE=off npm run build` |
| Build output directory | `dist/web` |

`API_BASE=off npm run build` writes the playable SPA to `dist/web/` with `apiBase: null` in `config.json`. All game logic, content, fonts, icons, and audio run in the browser, with no API server or database in production.

### Git-integrated deployment

1. Connect the repository to Cloudflare Pages with project name `adversary` and production branch `main`.
2. Set the build command to `API_BASE=off npm run build` and the build output directory to `dist/web`.
3. Select Node.js 22+ in the build environment (`NODE_VERSION=22`).

Pushes to `main` publish to `https://adversary-game.davebarton.cc` (and `https://adversary-9gp.pages.dev`); pull requests get preview URLs automatically.

### Direct upload / CLI deployment

Build locally and upload `dist/web` with Wrangler:

```bash
npm ci
API_BASE=off npm run build
npx wrangler pages deploy dist/web --project-name adversary
```

Authenticate once with `npx wrangler login`, or set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in CI.

### Security headers and caching (`dist/web/_headers`)

`scripts/build-web.mjs` emits `dist/web/_headers`, which Cloudflare Pages reads to set edge response headers:

- Strict CSP (`/*`): `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; media-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
- Transport security (`/*`): `Strict-Transport-Security: max-age=31536000; includeSubDomains`
- Clickjacking and MIME protection (`/*`): `X-Frame-Options: DENY` and `X-Content-Type-Options: nosniff`
- Referrer privacy (`/*`): `Referrer-Policy: no-referrer`
- Immutable asset caching (`/assets/*`): `Cache-Control: public, max-age=31536000, immutable` on hashed bundles, fonts, icons, and media assets. Entry points (`index.html`, `config.json`, `content/manifest.json`) stay uncached or short-lived so updates take effect right away.

### Custom domain (`adversary-game.davebarton.cc`)

1. In the Cloudflare dashboard, open Workers & Pages, select `adversary`, and open Custom domains.
2. Add `adversary-game.davebarton.cc` and create the prompted DNS record (CNAME or Cloudflare-managed zone).
3. Cloudflare provisions and renews the TLS certificate automatically.

## Showcase site on GitHub Pages

The showcase site at `https://adversary.davebarton.cc` is built by `npm run build:pages` into `dist/pages/` and published through GitHub Pages. See [PAGES.md](PAGES.md) for its build pipeline, layout, and workflow configuration.

## Cost shape

- Static asset serving, CDN bandwidth, preview deployments, and managed TLS on the Cloudflare Pages free tier cost $0/month.
- Because `API_BASE=off npm run build` sets `apiBase: null` in `dist/web/config.json`, no Workers, Functions, API gateways, or databases run per player session. Running costs stay at $0/month.
- GitHub Pages hosts `dist/pages/` at `https://adversary.davebarton.cc` for $0/month.
