import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildWeb } from '../scripts/build-web.mjs';
import { MIME } from '../scripts/dev-server.mjs';
import { setAudio, setMusicMode, unlock, sfx, SFX_ASSETS, MUSIC_ASSETS } from '../web/js/audio.js';
import { initApi, getDaily, getBoard, submitRun, putProfile, getProfileRemote } from '../web/js/api.js';
import { ART_MEDIA } from '../web/js/term.js';
import { DEFAULT_SETTINGS } from '../web/js/app.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const AUDIO_FILES = [
  'deploy.mp3',
  'reveal.mp3',
  'evict.mp3',
  'block.mp3',
  'hit.mp3',
  'win.mp3',
  'lose.mp3',
  'stinger.mp3',
  'music-menu.mp3',
  'music-battle.mp3',
];

const ART_FILES = [
  'hero-banner.webp',
  'adversary-portrait.webp',
  'defender-portrait.webp',
  'boss-breach.webp',
  'victory-contained.webp',
];

test('all 10 audio MP3s and 5 art WebPs exist and are non-empty', () => {
  for (const f of AUDIO_FILES) {
    const p = path.join(root, 'web/assets/audio', f);
    assert.ok(existsSync(p), `missing audio asset: ${f}`);
    assert.ok(statSync(p).size > 0, `empty audio asset: ${f}`);
  }
  for (const f of ART_FILES) {
    const p = path.join(root, 'web/assets/art', f);
    assert.ok(existsSync(p), `missing art asset: ${f}`);
    assert.ok(statSync(p).size > 0, `empty art asset: ${f}`);
  }
});

test('buildWeb copies audio and art into dist/web/assets and supports API_BASE=off', async () => {
  const { dist } = await buildWeb({ apiBase: 'off' });
  for (const f of AUDIO_FILES) {
    const p = path.join(dist, 'assets/audio', f);
    assert.ok(existsSync(p), `dist missing audio asset: ${f}`);
    assert.ok(statSync(p).size > 0, `dist empty audio asset: ${f}`);
  }
  for (const f of ART_FILES) {
    const p = path.join(dist, 'assets/art', f);
    assert.ok(existsSync(p), `dist missing art asset: ${f}`);
    assert.ok(statSync(p).size > 0, `dist empty art asset: ${f}`);
  }
  const offCfg = JSON.parse(readFileSync(path.join(dist, 'config.json'), 'utf8'));
  assert.equal(offCfg.apiBase, null);

  await buildWeb({ apiBase: '' });
  const emptyOptCfg = JSON.parse(readFileSync(path.join(dist, 'config.json'), 'utf8'));
  assert.equal(emptyOptCfg.apiBase, null);

  const prevApiBase = process.env.API_BASE;
  try {
    process.env.API_BASE = '';
    await buildWeb();
    const emptyEnvCfg = JSON.parse(readFileSync(path.join(dist, 'config.json'), 'utf8'));
    assert.equal(emptyEnvCfg.apiBase, null);
  } finally {
    if (prevApiBase === undefined) delete process.env.API_BASE;
    else process.env.API_BASE = prevApiBase;
  }

  await buildWeb();
  const defCfg = JSON.parse(readFileSync(path.join(dist, 'config.json'), 'utf8'));
  assert.equal(defCfg.apiBase, '/api');
});

test('buildWeb writes dist/web/_headers with strict security headers and immutable /assets/* caching', async () => {
  const { dist } = await buildWeb({ apiBase: 'off' });
  const headersPath = path.join(dist, '_headers');
  assert.ok(existsSync(headersPath), 'dist/web/_headers should exist');
  const headers = readFileSync(headersPath, 'utf8');

  assert.match(headers, /^\/\*\r?\n/m);
  assert.ok(headers.includes("default-src 'self'"), 'CSP missing default-src self');
  assert.ok(headers.includes("frame-ancestors 'none'"), 'CSP missing frame-ancestors none');
  assert.ok(headers.includes('Strict-Transport-Security: max-age=31536000; includeSubDomains'));
  assert.ok(headers.includes('X-Content-Type-Options: nosniff'));
  assert.ok(headers.includes('X-Frame-Options: DENY'));
  assert.ok(headers.includes('Referrer-Policy: no-referrer'));
  assert.match(headers, /^\/assets\/\*\r?\n\s+Cache-Control: public, max-age=31536000, immutable/m);
});

test('dev-server MIME table covers audio, image, video and caption extensions', () => {
  assert.equal(MIME['.mp3'], 'audio/mpeg');
  assert.equal(MIME['.webp'], 'image/webp');
  assert.equal(MIME['.png'], 'image/png');
  assert.equal(MIME['.mp4'], 'video/mp4');
  assert.equal(MIME['.webm'], 'video/webm');
  assert.equal(MIME['.vtt'], 'text/vtt');
});

test('audio module maps signature SFX and music tracks and degrades safely offline/headless', () => {
  const sigEvents = ['deploy', 'reveal', 'evict', 'block', 'hit', 'big', 'win', 'lose', 'stinger', 'levelup'];
  for (const ev of sigEvents) {
    assert.ok(SFX_ASSETS[ev], `missing SFX_ASSETS mapping for ${ev}`);
    const file = path.join(root, 'web', SFX_ASSETS[ev].src);
    assert.ok(existsSync(file), `mapped SFX file missing: ${SFX_ASSETS[ev].src}`);
  }
  for (const mode of ['menu', 'battle']) {
    assert.ok(MUSIC_ASSETS[mode], `missing MUSIC_ASSETS mapping for ${mode}`);
    const file = path.join(root, 'web', MUSIC_ASSETS[mode]);
    assert.ok(existsSync(file), `mapped music file missing: ${MUSIC_ASSETS[mode]}`);
  }

  setAudio({ volume: 0.4, mute: false, musicVolume: 0.3, musicMute: false });
  setMusicMode('menu');
  setMusicMode('battle');
  setMusicMode('off');
  unlock();
  for (const name of Object.keys(sfx)) {
    assert.doesNotThrow(() => sfx[name](), `sfx.${name}() threw in headless mode`);
  }
});

test('term ART_MEDIA maps all 5 WebP artworks with SVG fallback kinds', () => {
  const expectedKinds = ['hero', 'adversary', 'hacker', 'defender', 'analyst', 'breach', 'victory'];
  const usedSrcs = new Set();
  for (const k of expectedKinds) {
    assert.ok(ART_MEDIA[k], `missing ART_MEDIA[${k}]`);
    assert.ok(['hacker', 'analyst'].includes(ART_MEDIA[k].fallback), `invalid fallback for ${k}`);
    const file = path.join(root, 'web', ART_MEDIA[k].src);
    assert.ok(existsSync(file), `mapped art file missing: ${ART_MEDIA[k].src}`);
    usedSrcs.add(path.basename(ART_MEDIA[k].src));
  }
  for (const f of ART_FILES) assert.ok(usedSrcs.has(f), `art file not wired in ART_MEDIA: ${f}`);
});

test('app DEFAULT_SETTINGS exposes musicVolume and musicMute', () => {
  assert.equal(typeof DEFAULT_SETTINGS.musicVolume, 'number');
  assert.equal(typeof DEFAULT_SETTINGS.musicMute, 'boolean');
});

test('api client skips fetch when apiBase is null or empty and ignores non-object config.json', async () => {
  const origFetch = globalThis.fetch;
  const calls = [];
  let nextConfig = null;
  let configOk = true;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (String(url) === 'config.json') {
      return { ok: configOk, json: async () => nextConfig };
    }
    return { ok: true, json: async () => ({ daily: true }) };
  };

  try {
    // Non-object / null config.json preserves the existing /api configuration
    for (const invalid of [null, 'off', 123, []]) {
      nextConfig = invalid;
      await initApi();
      calls.length = 0;
      const r = await getDaily();
      assert.equal(r.ok, true);
      assert.deepEqual(calls, ['/api/daily']);
    }

    // apiBase: null disables all remote API calls without invoking fetch
    nextConfig = { apiBase: null, version: 'test' };
    await initApi();
    calls.length = 0;

    for (const r of [
      await getDaily(),
      await getBoard('daily:2026-12-02'),
      await submitRun({ scenario: 'enterprise' }),
      await putProfile({ xp: 10 }),
      await getProfileRemote(),
    ]) {
      assert.deepEqual(r, { ok: false, error: 'offline' });
    }
    assert.equal(calls.length, 0, `expected zero fetch calls when apiBase is null, got: ${calls.join(', ')}`);

    // Failed config.json response also leaves offline configuration intact
    configOk = false;
    nextConfig = { apiBase: '/api' };
    await initApi();
    calls.length = 0;
    assert.deepEqual(await getDaily(), { ok: false, error: 'offline' });
    assert.equal(calls.length, 0);

    // apiBase: '' disables remote API calls without invoking fetch
    configOk = true;
    nextConfig = { apiBase: '', version: 'test' };
    await initApi();
    calls.length = 0;
    assert.deepEqual(await getDaily(), { ok: false, error: 'offline' });
    assert.equal(calls.length, 0);
  } finally {
    configOk = true;
    nextConfig = { apiBase: '/api' };
    await initApi();
    globalThis.fetch = origFetch;
  }
});
