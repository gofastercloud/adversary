import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPages } from '../scripts/build-pages.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const DEMO_FILES = [
  'adversary-demo.mp4',
  'adversary-demo.webm',
  'adversary-demo.png',
  'adversary-demo.vtt',
  'adversary-demo.srt',
  'adversary-tutorial.mp4',
  'adversary-tutorial.webm',
  'adversary-tutorial.png',
  'adversary-tutorial.vtt',
  'adversary-tutorial.srt',
];

const ART_FILES = [
  'hero-banner.webp',
  'adversary-portrait.webp',
  'defender-portrait.webp',
  'boss-breach.webp',
  'victory-contained.webp',
];

const AUDIO_FILES = [
  'block.mp3',
  'deploy.mp3',
  'evict.mp3',
  'hit.mp3',
  'lose.mp3',
  'music-battle.mp3',
  'music-menu.mp3',
  'reveal.mp3',
  'stinger.mp3',
  'win.mp3',
];

test('buildPages assembles dist/pages with showcase site, CNAME, .nojekyll, media, fonts, and no /play', async () => {
  const { dist } = await buildPages();
  assert.equal(dist, path.join(root, 'dist/pages'));

  for (const rel of ['index.html', 'styles.css', 'app.js']) {
    const p = path.join(dist, rel);
    assert.ok(existsSync(p), `missing dist/pages/${rel}`);
    assert.ok(statSync(p).size > 0, `empty dist/pages/${rel}`);
  }

  const cnamePath = path.join(dist, 'CNAME');
  assert.ok(existsSync(cnamePath), 'missing dist/pages/CNAME');
  assert.equal(readFileSync(cnamePath, 'utf8'), 'adversary.davebarton.cc\n');

  const nojekyllPath = path.join(dist, '.nojekyll');
  assert.ok(existsSync(nojekyllPath), 'missing dist/pages/.nojekyll');
  assert.equal(statSync(nojekyllPath).size, 0, '.nojekyll should be empty');

  assert.equal(existsSync(path.join(dist, 'play')), false, 'dist/pages/play must NOT exist');

  for (const f of DEMO_FILES) {
    const p = path.join(dist, 'assets/demo', f);
    assert.ok(existsSync(p), `missing demo asset: ${f}`);
    assert.ok(statSync(p).size > 0, `empty demo asset: ${f}`);
  }

  for (const f of ART_FILES) {
    const p = path.join(dist, 'assets/art', f);
    assert.ok(existsSync(p), `missing art asset: ${f}`);
    assert.ok(statSync(p).size > 0, `empty art asset: ${f}`);
  }

  for (const f of AUDIO_FILES) {
    const p = path.join(dist, 'assets/audio', f);
    assert.ok(existsSync(p), `missing audio asset: ${f}`);
    assert.ok(statSync(p).size > 0, `empty audio asset: ${f}`);
  }

  const expectedFonts = readdirSync(path.join(root, 'web/fonts')).filter(f => f.endsWith('.woff2'));
  assert.ok(expectedFonts.length > 0, 'expected web/fonts to contain woff2 files');
  for (const f of expectedFonts) {
    const p = path.join(dist, 'assets/fonts', f);
    assert.ok(existsSync(p), `missing font asset: ${f}`);
    assert.ok(statSync(p).size > 0, `empty font asset: ${f}`);
  }
});

test('showcase index.html has strict CSP, zero inline scripts, Play CTA to Cloudflare Pages, and video demo', async () => {
  const { dist } = await buildPages();
  const html = readFileSync(path.join(dist, 'index.html'), 'utf8');

  // Strict CSP
  const cspMatch = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);
  assert.ok(cspMatch, 'missing Content-Security-Policy meta tag');
  const csp = cspMatch[1];
  assert.ok(csp.includes("default-src 'self'"), 'CSP must include default-src self');
  assert.ok(csp.includes("script-src 'self'"), 'CSP must include script-src self');
  assert.ok(!csp.includes('unsafe-inline') || !/script-src[^;]*unsafe-inline/.test(csp), 'CSP script-src must not allow unsafe-inline');

  // Zero inline <script> blocks
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length > 0, 'expected at least one external <script> tag');
  for (const [, attrs, body] of scripts) {
    assert.ok(/\bsrc\s*=/i.test(attrs), 'every <script> tag must use an external src attribute');
    assert.equal(body.trim(), '', 'inline <script> bodies are forbidden');
  }

  // Zero inline event handlers
  assert.equal(/\son[a-z]+\s*=/i.test(html), false, 'inline event handlers are forbidden');

  // Play CTAs point directly to Cloudflare Pages game
  assert.ok(html.includes('https://adversary-game.davebarton.cc'), 'index.html must link to https://adversary-game.davebarton.cc');
  assert.equal(/href=["']\/?play\/?["']/i.test(html), false, 'index.html must not link to /play/');

  // Hero artwork
  assert.ok(html.includes('assets/art/hero-banner.webp'), 'index.html must reference assets/art/hero-banner.webp');

  // Demo video with poster, webm, mp4, and vtt captions
  assert.ok(/<video\b[^>]*\bcontrols\b[^>]*\bplaysinline\b[^>]*\bpreload="metadata"[^>]*\bposter="assets\/demo\/adversary-demo\.png"/i.test(html), 'video tag missing required attributes');
  assert.ok(html.includes('src="assets/demo/adversary-demo.webm"'), 'missing webm source');
  assert.ok(html.includes('type="video/webm"'), 'missing webm MIME type');
  assert.ok(html.includes('src="assets/demo/adversary-demo.mp4"'), 'missing mp4 source');
  assert.ok(html.includes('type="video/mp4"'), 'missing mp4 MIME type');
  assert.ok(/<track\b[^>]*kind="captions"[^>]*src="assets\/demo\/adversary-demo\.vtt"[^>]*srclang="en"[^>]*label="English"[^>]*default/i.test(html), 'missing VTT captions track');

  // 120-second How-to-Play tutorial section, nav link, hero CTA, video, and 5-step chapter guide
  assert.ok(/<nav\b[^>]*>[\s\S]*href="#tutorial"[\s\S]*<\/nav>/i.test(html), 'primary nav missing #tutorial link');
  assert.ok(/<div class="hero-actions">[\s\S]*href="#tutorial"[\s\S]*<\/div>/i.test(html), 'hero actions missing #tutorial CTA');
  assert.ok(/<section\b[^>]*id="tutorial"[^>]*>/i.test(html), 'missing #tutorial section');
  assert.ok(/<video\b[^>]*\bcontrols\b[^>]*\bplaysinline\b[^>]*\bpreload="metadata"[^>]*\bposter="assets\/demo\/adversary-tutorial\.png"/i.test(html), 'tutorial video tag missing required attributes');
  assert.ok(html.includes('src="assets/demo/adversary-tutorial.webm"'), 'missing tutorial webm source');
  assert.ok(html.includes('src="assets/demo/adversary-tutorial.mp4"'), 'missing tutorial mp4 source');
  assert.ok(/<track\b[^>]*kind="captions"[^>]*src="assets\/demo\/adversary-tutorial\.vtt"[^>]*srclang="en"[^>]*label="English"[^>]*default/i.test(html), 'missing tutorial VTT captions track');
  for (const chapter of [
    'Setup &amp; Doctrines',
    'Campaign Intel &amp; Briefing',
    'Wards &amp; Retain 1',
    'Detection &amp; SOAR Cascade',
    'Post-Incident Hardening Mods',
  ]) {
    assert.ok(html.includes(chapter), `missing tutorial chapter: ${chapter}`);
  }

  // Footer requirements
  assert.ok(html.includes('https://github.com/gofastercloud/adversary'), 'missing GitHub repo link');
  assert.ok(html.includes('ATT&amp;CK®') || html.includes('ATT&CK®'), 'missing MITRE ATT&CK trademark notice');
  assert.ok(html.includes('EMB3D™'), 'missing EMB3D trademark notice');
  assert.ok(html.includes('MIT'), 'missing MIT licence notice');
  assert.ok(html.includes('adversary.davebarton.cc'), 'missing GitHub Pages domain note');
});

test('styles.css uses only self-hosted fonts (max 2 families) and zero external CDNs', async () => {
  const { dist } = await buildPages();
  const css = readFileSync(path.join(dist, 'styles.css'), 'utf8');

  assert.equal(/https?:\/\//i.test(css), false, 'styles.css must not reference external URLs');
  const fontFamilies = new Set([...css.matchAll(/@font-face\s*\{[^}]*font-family:\s*['"]([^'"]+)['"]/g)].map(m => m[1]));
  assert.ok(fontFamilies.size >= 1 && fontFamilies.size <= 2, `expected 1-2 @font-face families, got ${fontFamilies.size}`);
});

test('docs/PAGES.md documents local preview, build:pages, custom domain, game URL, and GitHub Pages workflow', () => {
  const docPath = path.join(root, 'docs/PAGES.md');
  assert.ok(existsSync(docPath), 'missing docs/PAGES.md');
  const md = readFileSync(docPath, 'utf8');
  assert.ok(md.includes('npm run build:pages'), 'docs/PAGES.md missing build:pages command');
  assert.ok(md.includes('adversary-demo.{mp4,webm,png,vtt,srt}'), 'docs/PAGES.md missing 60s demo asset list');
  assert.ok(md.includes('adversary-tutorial.{mp4,webm,png,vtt,srt}'), 'docs/PAGES.md missing 120s tutorial asset list');
  assert.ok(md.includes('adversary.davebarton.cc'), 'docs/PAGES.md missing showcase custom domain');
  assert.ok(md.includes('https://adversary-game.davebarton.cc'), 'docs/PAGES.md missing game URL');
  assert.ok(md.includes('.github/workflows/pages.yml'), 'docs/PAGES.md missing workflow path');
  assert.ok(md.includes('actions/deploy-pages'), 'docs/PAGES.md missing GitHub Pages deploy action');
});
