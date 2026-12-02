# Deploying to Cloudflare Pages

ADVERSARY deploys as a pure static site on **Cloudflare Pages** (free tier) with zero backend compute or database cost.

| Setting | Value |
|---|---|
| Project name | `adversary` |
| Live domain | `https://adversary-9gp.pages.dev` |
| Production branch | `main` |
| Build command | `npm run build:pages` |
| Build output directory | `dist/pages` |

`npm run build:pages` outputs the static site to `dist/pages/`, including the offline SPA mounted at `/play/` with `apiBase: null` in `config.json`. All game logic, content, fonts, icons and synthesised audio run locally in the browser, so there is no API server or database in production.

## Git-integrated deployment

1. Connect the repository to Cloudflare Pages with project name `adversary` and production branch `main`.
2. Set **Build command** to `npm run build:pages` and **Build output directory** to `dist/pages`.
3. Ensure Node.js 22+ is selected in the build environment (`NODE_VERSION=22`).

Pushes to `main` publish to `https://adversary-9gp.pages.dev`; pull requests receive preview URLs automatically.

## Direct upload / CLI deployment

Build locally and upload `dist/pages` directly with Wrangler:

```bash
npm ci
npm run build:pages
npx wrangler pages deploy dist/pages --project-name adversary
```

You will need to authenticate once with `npx wrangler login` (or provide `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in CI).

## Security headers and caching (`_headers`)

Cloudflare Pages reads `dist/pages/_headers` to attach response headers at the edge:

- **Strict CSP**: `default-src 'self'` (no remote script, font, or network origins).
- **Clickjacking & MIME protection**: `X-Frame-Options: DENY` and `X-Content-Type-Options: nosniff`.
- **Referrer privacy**: `Referrer-Policy: no-referrer`.
- **Caching**: `Cache-Control: public, max-age=31536000, immutable` on hashed/media assets (`assets/*`), while entry points (`index.html`, `config.json`, `content/manifest.json`) stay uncached or short-lived so updates propagate cleanly.

## Optional custom domain

To serve the site from your own domain:

1. Open **Workers & Pages → adversary → Custom domains** in the Cloudflare dashboard.
2. Add your hostname and configure the prompted DNS record (CNAME or Cloudflare-managed zone).
3. Cloudflare provisions and renews the TLS certificate automatically.

## Cost shape

On the Cloudflare Pages free tier:

- Static asset serving, global CDN bandwidth, preview deployments and managed TLS cost **$0/month**.
- Because the `/play/` SPA sets `apiBase: null`, no Workers, Functions, API gateways or databases are invoked per player session, keeping ongoing running costs at zero.
