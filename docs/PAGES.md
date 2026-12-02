# GitHub Pages Showcase Site

ADVERSARY uses a clean two-subdomain hosting architecture:

| Surface | Host | URL | Build output |
|---|---|---|---|
| Showcase & trailer site | GitHub Pages | `https://adversary.davebarton.cc` | `dist/pages/` |
| Playable browser game | Cloudflare Pages | `https://adversary-game.davebarton.cc` | `dist/web/` |

Every **Play** call to action on the showcase site links directly to `https://adversary-game.davebarton.cc`. The showcase build intentionally omits `/play/` so the two deployments stay decoupled.

## Building locally

Requires Node.js 22+.

```bash
npm run build:pages
```

`scripts/build-pages.mjs` assembles `dist/pages/` with:

- `index.html`, `styles.css`, and `app.js` copied from `site/`
- Narrated 60-second demo trailer, poster, and captions in `assets/demo/` (`adversary-demo.{mp4,webm,png,vtt,srt}`)
- Narrated 120-second How-to-Play tutorial video, poster, and captions in `assets/demo/` (`adversary-tutorial.{mp4,webm,png,vtt,srt}`)
- Artwork (`assets/art/*.webp`), audio previews (`assets/audio/*.mp3`), and self-hosted fonts (`assets/fonts/*.woff2`) copied from `web/`
- `CNAME` containing `adversary.davebarton.cc`
- `.nojekyll` (empty file) so GitHub Pages serves static assets directly without Jekyll processing

## Local preview

Serve `dist/pages/` over HTTP to test the built site, video captions, and audio previews:

```bash
python3 -m http.server 8765 --directory dist/pages
```

Open `http://127.0.0.1:8765` in your browser.

## Custom domain (`adversary.davebarton.cc`)

`npm run build:pages` writes `dist/pages/CNAME` with `adversary.davebarton.cc`. To connect the custom domain:

1. In your DNS provider for `davebarton.cc`, add a `CNAME` record:
   - **Name:** `adversary`
   - **Target:** `gofastercloud.github.io`
   *(Alternatively, if using apex records, point `A` / `AAAA` records to GitHub Pages' published IP addresses.)*
2. In the GitHub repository, open **Settings → Pages**:
   - Set **Source** to **GitHub Actions**.
   - Confirm **Custom domain** shows `adversary.davebarton.cc`.
   - Enable **Enforce HTTPS** once DNS propagation and certificate provisioning complete.

## GitHub Actions workflow (`.github/workflows/pages.yml`)

Install the following workflow at `.github/workflows/pages.yml` to build and deploy `dist/pages/` automatically on pushes to `main`:

```yaml
name: Deploy Showcase to GitHub Pages

on:
  push:
    branches: ["main"]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm

      - name: Install dependencies
        run: npm ci

      - name: Build showcase site
        run: npm run build:pages

      - name: Configure Pages
        uses: actions/configure-pages@v5

      - name: Upload Pages artefact
        uses: actions/upload-pages-artifact@v3
        with:
          path: dist/pages

  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4
```
