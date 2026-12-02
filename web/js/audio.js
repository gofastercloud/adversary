// Self-hosted MP3 SFX & looping crossfaded music (Web Audio) with seamless procedural Web Audio fallback.
export const SFX_ASSETS = {
  deploy: { src: 'assets/audio/deploy.mp3', rate: 1, gain: 0.9 },
  reveal: { src: 'assets/audio/reveal.mp3', rate: 1, gain: 0.9 },
  evict: { src: 'assets/audio/evict.mp3', rate: 1, gain: 0.95 },
  block: { src: 'assets/audio/block.mp3', rate: 1, gain: 0.9 },
  hit: { src: 'assets/audio/hit.mp3', rate: 1, gain: 0.95 },
  big: { src: 'assets/audio/hit.mp3', rate: 0.72, gain: 1.1 },
  win: { src: 'assets/audio/win.mp3', rate: 1, gain: 0.95 },
  lose: { src: 'assets/audio/lose.mp3', rate: 1, gain: 0.95 },
  stinger: { src: 'assets/audio/stinger.mp3', rate: 1, gain: 0.95 },
  levelup: { src: 'assets/audio/win.mp3', rate: 1.15, gain: 0.95 }
};

export const MUSIC_ASSETS = {
  menu: 'assets/audio/music-menu.mp3',
  battle: 'assets/audio/music-battle.mp3'
};

const FADE_S = 0.9;
const clamp01 = (v) => Math.max(0, Math.min(1, Number.isFinite(+v) ? +v : 0));

let ctx = null, master = null, musicMaster = null;
let vol = 0.5, muted = false;
let musicVol = 0.35, musicMuted = false;
let musicMode = 'off', unlocked = false, preloaded = false;
const buffers = new Map();
const pending = new Map();
const musicTracks = { menu: null, battle: null };

function ensure() {
  if (ctx) return ctx;
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : vol;
    master.connect(ctx.destination);
    musicMaster = ctx.createGain();
    musicMaster.gain.value = musicMuted ? 0 : musicVol;
    musicMaster.connect(ctx.destination);
  } catch {
    ctx = null;
    master = null;
    musicMaster = null;
  }
  return ctx;
}

function loadBuffer(src) {
  if (buffers.has(src)) {
    const v = buffers.get(src);
    return Promise.resolve(v === 'failed' ? null : v);
  }
  if (pending.has(src)) return pending.get(src);
  const c = ensure();
  if (!c || typeof fetch !== 'function') return Promise.resolve(null);
  const p = fetch(src)
    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); })
    .then(ab => c.decodeAudioData(ab))
    .then(buf => { buffers.set(src, buf); pending.delete(src); return buf; })
    .catch(() => { buffers.set(src, 'failed'); pending.delete(src); return null; });
  pending.set(src, p);
  return p;
}

function preloadSfx() {
  if (preloaded || typeof window === 'undefined') return;
  preloaded = true;
  const seen = new Set();
  for (const spec of Object.values(SFX_ASSETS)) {
    if (!seen.has(spec.src)) { seen.add(spec.src); loadBuffer(spec.src); }
  }
}

function playSample(key) {
  const spec = SFX_ASSETS[key];
  if (!spec || muted) return false;
  const c = ensure();
  if (!c || !master) return false;
  const cached = buffers.get(spec.src);
  if (!cached || cached === 'failed') {
    if (!cached) loadBuffer(spec.src);
    return false;
  }
  try {
    const src = c.createBufferSource();
    src.buffer = cached;
    if (spec.rate && spec.rate !== 1) src.playbackRate.value = spec.rate;
    const g = c.createGain();
    g.gain.value = spec.gain ?? 1;
    src.connect(g);
    g.connect(master);
    src.start(c.currentTime);
    return true;
  } catch {
    return false;
  }
}

function fadeOutTrack(key, dur = FADE_S) {
  const tr = musicTracks[key];
  const c = ctx;
  if (!tr || !c) return;
  if (tr.stopTimer) { clearTimeout(tr.stopTimer); tr.stopTimer = null; }
  try {
    const t = c.currentTime;
    tr.gainNode.gain.cancelScheduledValues(t);
    tr.gainNode.gain.setValueAtTime(Math.max(0.0001, tr.gainNode.gain.value), t);
    tr.gainNode.gain.linearRampToValueAtTime(0.0001, t + dur);
  } catch { /* ignore */ }
  tr.stopTimer = setTimeout(() => {
    try { tr.srcNode.stop(); } catch { /* already stopped */ }
    try { tr.srcNode.disconnect(); tr.gainNode.disconnect(); } catch { /* ignore */ }
    if (musicTracks[key] === tr) musicTracks[key] = null;
  }, Math.ceil((dur + 0.08) * 1000));
}

function fadeInTrack(key) {
  const c = ensure();
  if (!c || !musicMaster) return;
  const existing = musicTracks[key];
  if (existing) {
    if (existing.stopTimer) { clearTimeout(existing.stopTimer); existing.stopTimer = null; }
    try {
      const t = c.currentTime;
      existing.gainNode.gain.cancelScheduledValues(t);
      existing.gainNode.gain.setValueAtTime(Math.max(0.0001, existing.gainNode.gain.value), t);
      existing.gainNode.gain.linearRampToValueAtTime(1, t + FADE_S);
    } catch { /* ignore */ }
    return;
  }
  const srcUrl = MUSIC_ASSETS[key];
  if (!srcUrl) return;
  loadBuffer(srcUrl).then(buf => {
    if (!buf || musicMode !== key || musicMuted || !unlocked || !ctx || ctx.state !== 'running' || musicTracks[key]) return;
    try {
      const srcNode = ctx.createBufferSource();
      srcNode.buffer = buf;
      srcNode.loop = true;
      const gainNode = ctx.createGain();
      const t = ctx.currentTime;
      gainNode.gain.setValueAtTime(0.0001, t);
      srcNode.connect(gainNode);
      gainNode.connect(musicMaster);
      srcNode.start(t);
      gainNode.gain.linearRampToValueAtTime(1, t + FADE_S);
      musicTracks[key] = { srcNode, gainNode, stopTimer: null };
    } catch { /* ignore */ }
  });
}

function syncMusic() {
  const c = ensure();
  if (!c) return;
  if (musicMuted || musicMode === 'off' || !unlocked || c.state !== 'running') {
    fadeOutTrack('menu', 0.35);
    fadeOutTrack('battle', 0.35);
    return;
  }
  const other = musicMode === 'menu' ? 'battle' : 'menu';
  fadeOutTrack(other, FADE_S);
  fadeInTrack(musicMode);
}

export function setAudio({ volume, mute, musicVolume, musicMute } = {}) {
  if (volume != null) vol = clamp01(volume);
  if (mute != null) muted = !!mute;
  if (musicVolume != null) musicVol = clamp01(musicVolume);
  if (musicMute != null) musicMuted = !!musicMute;
  if (master) master.gain.value = muted ? 0 : vol;
  if (musicMaster) musicMaster.gain.value = musicMuted ? 0 : musicVol;
  if (musicVolume != null || musicMute != null) syncMusic();
}

export function setMusicMode(mode) {
  if (mode !== 'menu' && mode !== 'battle' && mode !== 'off') return;
  if (mode === musicMode) {
    if (mode !== 'off' && unlocked && !musicMuted && !musicTracks[mode]) syncMusic();
    return;
  }
  musicMode = mode;
  syncMusic();
}

export function unlock() {
  unlocked = true;
  const c = ensure();
  if (!c) return;
  preloadSfx();
  if (c.state === 'suspended') {
    c.resume().then(() => syncMusic()).catch(() => {});
  } else {
    syncMusic();
  }
}

// ── Procedural Web Audio primitives (used for UI ticks & automatic offline/fallback SFX)
function env(g, t0, a, d, peak = 1) { g.gain.cancelScheduledValues(t0); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + a); g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d); }
function tone(freq, { t = 0, type = 'square', a = 0.005, d = 0.15, peak = 0.25, slide = 0, detune = 0 } = {}) {
  const c = ensure(); if (!c || muted) return; const t0 = c.currentTime + t;
  const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t0); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + a + d); o.detune.value = detune;
  env(g, t0, a, d, peak); o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + a + d + 0.05);
}
function noise({ t = 0, d = 0.2, peak = 0.2, hp = 800, lp = 8000 } = {}) {
  const c = ensure(); if (!c || muted) return; const t0 = c.currentTime + t; const n = c.sampleRate * d;
  const buf = c.createBuffer(1, n, c.sampleRate); const ch = buf.getChannelData(0); for (let i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = c.createBufferSource(); s.buffer = buf; const g = c.createGain(); const f1 = c.createBiquadFilter(); f1.type = 'highpass'; f1.frequency.value = hp; const f2 = c.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = lp;
  env(g, t0, 0.003, d, peak); s.connect(f1); f1.connect(f2); f2.connect(g); g.connect(master); s.start(t0);
}
const N = (semi) => 440 * Math.pow(2, (semi - 9) / 12);
const sampleOr = (key, fallback) => () => { if (!muted && !playSample(key)) fallback(); };

export const sfx = {
  click() { tone(520, { d: .05, peak: .12, type: 'triangle' }); },
  hover() { tone(880, { d: .025, peak: .04, type: 'sine' }); },
  card() { noise({ d: .12, peak: .12, hp: 1200 }); tone(300, { d: .1, peak: .12, slide: -120, type: 'triangle' }); },
  deploy: sampleOr('deploy', () => { tone(N(0), { d: .12, peak: .22 }); tone(N(7), { t: .07, d: .16, peak: .2 }); noise({ d: .1, peak: .08 }); }),
  reveal: sampleOr('reveal', () => { tone(N(12), { d: .08, peak: .2, type: 'triangle' }); tone(N(19), { t: .06, d: .18, peak: .2, type: 'triangle' }); }),
  evict: sampleOr('evict', () => { noise({ d: .35, peak: .28, hp: 300, lp: 3000 }); tone(N(-5), { d: .25, peak: .3, slide: -140, type: 'sawtooth' }); tone(N(7), { t: .1, d: .2, peak: .2 }); }),
  block: sampleOr('block', () => { tone(N(-12), { d: .1, peak: .3, type: 'square' }); noise({ d: .08, peak: .15, hp: 2000 }); tone(N(0), { t: .06, d: .2, peak: .18, type: 'triangle' }); }),
  hit: sampleOr('hit', () => { noise({ d: .3, peak: .35, hp: 100, lp: 1200 }); tone(110, { d: .3, peak: .4, slide: -60, type: 'sawtooth' }); }),
  big: sampleOr('big', () => { noise({ d: .7, peak: .4, hp: 60, lp: 900 }); tone(70, { d: .7, peak: .5, slide: -30, type: 'sawtooth' }); }),
  adv() { tone(N(-12), { d: .18, peak: .22, type: 'sawtooth' }); tone(N(-11), { t: .02, d: .2, peak: .18, type: 'sawtooth' }); },
  energy() { tone(N(5), { d: .05, peak: .1, type: 'triangle' }); },
  coin() { tone(N(19), { d: .05, peak: .15, type: 'square' }); tone(N(24), { t: .06, d: .16, peak: .15, type: 'square' }); },
  buy() { sfx.coin(); tone(N(16), { t: .12, d: .2, peak: .12 }); },
  tick() { tone(1200, { d: .02, peak: .06 }); },
  turn() { tone(N(0), { d: .1, peak: .15, type: 'triangle' }); tone(N(4), { t: .08, d: .1, peak: .15, type: 'triangle' }); tone(N(7), { t: .16, d: .18, peak: .15, type: 'triangle' }); },
  win: sampleOr('win', () => { [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => tone(N(s), { t: i * .09, d: .3, peak: .22, type: 'square' })); }),
  lose: sampleOr('lose', () => { [7, 5, 2, -2].forEach((s, i) => tone(N(s - 12), { t: i * .22, d: .5, peak: .25, type: 'sawtooth', slide: -40 })); }),
  ach(tier = 'bronze') { const base = { bronze: 0, silver: 2, gold: 4, platinum: 7 }[tier] ?? 0; [0, 4, 7, 12].forEach((s, i) => tone(N(base + s + 7), { t: i * .08, d: .45, peak: .2, type: 'triangle' })); tone(N(base + 31), { t: .4, d: .6, peak: .12, type: 'sine' }); },
  secret() { [12, 15, 19, 22, 27].forEach((s, i) => tone(N(s), { t: i * .06, d: .5, peak: .16, type: 'sine', detune: i * 6 })); noise({ t: .1, d: .5, peak: .05, hp: 4000 }); },
  levelup: sampleOr('levelup', () => { [0, 4, 7, 11, 14, 19, 23, 26].forEach((s, i) => tone(N(s), { t: i * .1, d: .5, peak: .2, type: 'square' })); }),
  error() { tone(160, { d: .18, peak: .2, type: 'sawtooth' }); },
  whoosh() { noise({ d: .4, peak: .12, hp: 400, lp: 4000 }); },
  flip() { noise({ d: .06, peak: .1, hp: 3000 }); tone(N(10), { d: .06, peak: .08, type: 'triangle' }); },
  stinger: sampleOr('stinger', () => { tone(N(-12), { d: .6, peak: .3, type: 'sawtooth', slide: 30 }); tone(N(-5), { t: .1, d: .6, peak: .22, type: 'sawtooth' }); noise({ d: .5, peak: .1, hp: 100, lp: 700 }); })
};
