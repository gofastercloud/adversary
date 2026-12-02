import { html, Icon, useState, useEffect, useRef, useLayoutEffect, useMemo, cx, store, useStore, tip, Refs, RefLink, Modal, Sigil, clock, pct, sleep, hideTip } from './ui.js';
import * as app from './app.js';
import { Card, CardTip, AssetTile } from './components.js';
import { logLine, whySummary } from './eventlog.js';
import * as B from '../../engine/battle.js';
import { describeCard } from '../../engine/describe.js';
import { sfx } from './audio.js';
import { burst, glyphBurst, ripple, glitchScreen, flyClone, accessBanner, bossEntrance, floater, stamp, banner, shake, flash, combo, comboCallout, centerOf, assetEl, confetti, motionOK } from './fx.js';
import { flashBg } from './bg.js';
import { tutAllows, tutAllowsEnd } from './docs.js';
import { Count, Decrypt } from './term.js';
import { intentWardSummary } from './intent-ward.js';

const TACTIC_ICON = { 'reconnaissance': 'search', 'resource-development': 'package', 'initial-access': 'door-open', 'execution': 'terminal', 'persistence': 'anchor', 'privilege-escalation': 'trending-up', 'stealth': 'ghost', 'defense-evasion': 'ghost', 'defense-impairment': 'shield-off', 'credential-access': 'key-round', 'discovery': 'radar', 'lateral-movement': 'route', 'collection': 'archive', 'command-and-control': 'radio-tower', 'exfiltration': 'upload', 'impact': 'bomb', 'inhibit-response-function': 'siren', 'impair-process-control': 'factory' };
const tname = (content, t) => content.tactics[t]?.name || t;

function groupPlays(events) {
  const plays = []; let cur = null;
  for (const e of events) {
    if (e.t === 'adv_play') { cur = { play: e, evs: [] }; plays.push(cur); } else if (cur && !['round', 'draw', 'reshuffle', 'reveal'].includes(e.t)) cur.evs.push(e);
  }
  return plays.map(p => {
    const bl = p.evs.find(e => e.t === 'blocked');
    const visible = p.evs.some(e => ['damage', 'exfil', 'asset_down', 'disabled', 'canary'].includes(e.t));
    return { ...p, outcome: bl ? 'blocked' : visible ? 'landed' : 'unseen', why: bl?.why, ward: bl?.ward };
  });
}

export function BattleScreen() {
  const s = useStore(); const { content, run } = s; const b = run.battle;
  const [sel, setSel] = useState(null);            // {iid} | {power:true}
  const [log, setLog] = useState([]);
  const [hit, setHit] = useState({});
  const [preview, setPreview] = useState(null);
  const [sideOpen, setSideOpen] = useState(false);
  const [pop, setPop] = useState(null);            // 'pol' | 'relic': which deck-row chip popover is open
  const popRef = useRef();
  const [inspect, setInspect] = useState(null);
  const fieldRef = useRef(); const [links, setLinks] = useState([]);
  const adv = content.adversaryMeta[b.adv.id] || {}; const advData = content.adversaries[b.adv.id];
  const hold = s.holdBattle; const stage = s.stage;
  const dragRef = useRef(null);

  // ── log
  const comboLog = (bb, e) => {
    const aName = e.asset ? (bb.assets.find(a => a.id === e.asset)?.name || e.asset) : '';
    return { t: clock(bb.round), cls: 'good', text: `⚡ ${(e.name || 'Combo').toUpperCase()} — ${e.note || ''}${aName ? ` (${aName})` : ''}`, refs: [] };
  };
  const addLog = (evs, bb = b) => setLog(l => [...l, ...evs.map(e => (e.t === 'combo' ? comboLog(bb, e) : logLine(content, bb, e))).filter(Boolean)].slice(-80));
  useEffect(() => { if (b.round === 1 && !log.length) addLog([{ t: 'round', n: 1 }]); }, []);
  useEffect(() => { const t = run.node?.type; if (b.round !== 1 || (t !== 'boss' && t !== 'elite')) return; const id = setTimeout(() => { bossEntrance(b.adv.name.toUpperCase(), t === 'boss' ? 'APEX ADVERSARY DETECTED' : 'ELITE INTRUSION SET'); sfx.stinger(); }, 450); return () => clearTimeout(id); }, []);
  const logRef = useRef(); useEffect(() => { if (logRef.current) logRef.current.scrollTop = 1e9; }, [log]);
  // the policy and relic popovers close on an outside tap (the chips and the popover count as inside)
  useEffect(() => {
    if (!pop) return;
    const away = (e) => { if (!popRef.current?.contains(e.target)) setPop(null); };
    addEventListener('pointerdown', away); return () => removeEventListener('pointerdown', away);
  }, [pop]);

  // ── adjacency links + scale-to-fit (the battlefield always fits its panel, whatever the scenario)
  const innerRef = useRef(); const [fit, setFit] = useState(1);
  useLayoutEffect(() => {
    const calc = () => {
      const box = fieldRef.current, inner = innerRef.current; if (!box || !inner) return;
      const k = Math.min(1.18, (box.clientWidth - 12) / inner.offsetWidth, (box.clientHeight - 12) / inner.offsetHeight);
      setFit(k);
      const ir = inner.getBoundingClientRect(); const pos = {};
      inner.querySelectorAll('[data-asset]').forEach(el => { const r = el.getBoundingClientRect(); pos[el.dataset.asset] = { x: (r.left - ir.left + r.width / 2) / (ir.width / inner.offsetWidth), y: (r.top - ir.top + r.height / 2) / (ir.height / inner.offsetHeight) }; });
      const ls = []; const seen = new Set();
      for (const a of b.assets) for (const n of a.adjacent) { const key = [a.id, n].sort().join('|'); if (seen.has(key) || !pos[a.id] || !pos[n]) continue; seen.add(key); ls.push({ a: pos[a.id], b: pos[n], aId: a.id, bId: n, k: key }); }
      setLinks(ls);
    };
    calc(); const ro = new ResizeObserver(calc); if (fieldRef.current) ro.observe(fieldRef.current); if (innerRef.current) ro.observe(innerRef.current); addEventListener('resize', calc);
    const t = setTimeout(calc, 120); return () => { ro.disconnect(); removeEventListener('resize', calc); clearTimeout(t); };
  }, [b.assets.length, b.round, b.footholds.length]);

  // ── post-commit effects (floaters, stamps, sounds) for events from the player's own actions / resolved adversary turn
  const present = async (events, prev) => {
    await sleep(60);
    let evictCount = 0;
    for (const e of events) {
      const at = e.asset ? centerOf(assetEl(e.asset)) : { x: innerWidth / 2, y: innerHeight / 2 };
      switch (e.t) {
        case 'reveal': stamp('DETECTED', at.x, at.y - 10, '#3ad6ff'); ripple(at.x, at.y, { color: '#3ad6ff', size: 170 }); burst(at.x, at.y, { colors: ['#3ad6ff', '#fff'], n: 14 }); sfx.reveal(); break;
        case 'evict': evictCount++; stamp(e.quick ? 'EVICTED!' : 'EVICTED', at.x, at.y, '#4ade80'); glyphBurst(at.x, at.y, { colors: ['#39ff88', '#d6ffe4', '#fff'], n: 44, speed: 420 }); ripple(at.x, at.y, { color: '#39ff88', size: 220, ms: 800 }); sfx.evict(); shake(); if (e.quick) combo('QUICK RESPONSE', 'kill chain broken'); break;
        case 'deploy': case 'augment': ripple(at.x, at.y, { color: '#00ff9c', size: 190, square: true }); burst(at.x, at.y, { colors: ['#00ff9c', '#fff'], n: 14, speed: 160, shape: 'circle' }); sfx.deploy(); break;
        case 'blocked': floater('BLOCKED', at.x, at.y - 30, '#39ff88'); ripple(at.x, at.y, { color: '#39ff88', size: 200, ms: 650, square: true }); ripple(at.x, at.y, { color: '#d6ffe8', size: 120, ms: 500, square: true }); burst(at.x, at.y, { colors: ['#39ff88', '#fff'], n: 12, speed: 200 }); sfx.block(); break;
        case 'damage': floater('−' + e.n, at.x, at.y - 20, '#ff5470'); setHit(h => ({ ...h, [e.asset]: Date.now() })); sfx.hit(); shake(); flashBg(0.6); break;
        case 'asset_down': stamp('DOWN', at.x, at.y, '#ff5470'); shake(true); glitchScreen(700); sfx.big(); flash('#ff2e4e'); break;
        case 'exfil': floater('DATA LOST −' + e.n, at.x, at.y - 10, '#ffb02e'); sfx.hit(); break;
        case 'heal': if (e.n > 0) { floater('+' + e.n, at.x, at.y - 10, '#7dff9b'); sfx.coin(); } break;
        case 'isolate': stamp('ISOLATED', at.x, at.y, '#7be0ff'); sfx.deploy(); break;
        case 'canary': stamp('CANARY!', at.x, at.y, '#ffd23d'); sfx.secret?.(); burst(at.x, at.y, { colors: ['#ffd23d', '#fff'], n: 30 }); break;
        case 'aegis': case 'revive': stamp('REVIVED', at.x, at.y, '#b58cff'); confetti(40); sfx.win(); break;
        case 'disabled': floater('DISABLED', at.x, at.y - 20, '#ff9f43'); sfx.error(); break;
        case 'phase': banner('PHASE SHIFT', e.name, '#ff2e6e', 1800); sfx.stinger(); shake(true); break;
        case 'inject': banner('INJECT', e.title, '#f5c542', 1800); sfx.stinger(); break;
        case 'combo': comboCallout(e); sfx.secret?.(); if (e.asset) { const col = e.id === 'immutable_recovery' ? '#ffb02e' : '#00ff9c'; ripple(at.x, at.y, { color: col, size: 210, ms: 750, square: true }); burst(at.x, at.y, { colors: [col, '#ffd23d', '#fff'], n: 16, speed: 210 }); } break;
        case 'res': if (e.n < 0) { const hp = document.getElementById('res-bar'); const p = centerOf(hp); floater(String(e.n), p.x, p.y + 20, '#ff5470'); } break;
        default: break;
      }
      await sleep(40);
    }
  };

  const logEvents = (events, bb) => addLog(events.filter(e => e.from === 'battle' || true).map(({ from, ...e }) => e), bb);

  const doAction = async (action) => {
    if (s.tutorial && action.type === 'END_TURN' && !tutAllowsEnd(s.tutorial)) { floater('Follow the coach', innerWidth / 2, 160, '#5ad1ff'); return; }
    if (s.tutorial && action.type === 'FORFEIT') return;
    const full = { type: 'BATTLE', action };
    const r = app.step(full); if (!r.ok) { floater(r.error, innerWidth / 2, 120, '#ff9aad'); return; }
    const evs = r.events.filter(e => e.from === 'battle');
    if (action.type === 'PLAY') flyPlayed(action);
    if (action.type === 'END_TURN') {
      const plays = groupPlays(evs);
      setSel(null); sfx.turn(); flyHandOut();
      store.set({ stage: { plays, i: -1, intro: true } });
      await sleep(550);
      for (let i = 0; i < plays.length; i++) { store.set({ stage: { plays, i } }); sfx.adv(); await sleep(plays[i].outcome === 'unseen' ? 650 : 1050); }
      store.set({ stage: null });
    }
    app.commit(r, full);
    document.querySelectorAll('.hand .card').forEach(el => { el.style.visibility = ''; });
    logEvents(evs, r.run.battle);
    present(evs, b);
    if (r.run.battle.over) endOfBattle(r.run.battle);
    else if (action.type === 'RETAIN') sfx.click();
    else if (action.type !== 'END_TURN') sfx.card();
  };
  // card flourishes: the played card flies to its target and dissolves; the hand is swept to the deck at end of turn
  const targetPoint = (t = {}) => {
    const asset = t.asset || b.footholds.find(f => f.id === t.fid)?.asset || b.controls.find(k => k.kid === t.kid)?.asset;
    return asset ? centerOf(assetEl(asset)) : { x: innerWidth / 2, y: innerHeight * 0.38 };
  };
  const flyPlayed = (action) => {
    if (!motionOK()) return; const el = document.querySelector(`.hand .card[data-iid="${action.iid}"]`); if (!el) return;
    const to = targetPoint(action.target); const d = content.cards[b.cards[action.iid].id];
    flyClone(el, to, { ms: 440, scale: .35, rot: 10 }).then(() => { if (d.type === 'action') glyphBurst(to.x, to.y, { n: 18, colors: ['#ffd23d', '#fff'], speed: 260 }); });
  };
  const flyHandOut = () => {
    if (!motionOK()) return; const pile = document.querySelector('.pile .stack'); const to = pile ? centerOf(pile) : { x: 60, y: innerHeight - 100 };
    document.querySelectorAll('.hand .card').forEach((el, i) => {
      if (b.retainIid && el.dataset.iid === b.retainIid) return;
      flyClone(el, to, { ms: 380, scale: .22, rot: -14, delay: i * 45 });
      el.style.visibility = 'hidden';
    });
  };
  const endOfBattle = (nb) => {
    store.set({ holdBattle: true });
    const res = nb.result;
    if (res.won) { accessBanner(false, res.how === 'evicted' ? 'Adversary evicted: exposure maxed, the operation is burned' : 'Operation contained: the window closed with your crown jewels intact'); sfx.win(); confetti(120); flashBg(1); }
    else { accessBanner(true, res.how === 'goal' ? `Breach. The adversary achieved its goal: ${content.tuning.goals[b.goal?.kind]?.name || ''}` : res.how === 'jewel' ? 'Breach. A crown jewel was lost' : res.how === 'resilience' ? 'Breach. Resilience exhausted' : 'Operation abandoned'); sfx.lose(); shake(true); flashBg(1); }
  };

  // ── targeting
  const iid = sel?.iid; const card = iid ? content.cards[b.cards[iid].id] : null; const eff = iid ? B.effCard(content, b, iid) : null;
  const power = sel?.power ? content.doctrines[b.doctrine].power : null;
  const tk = power ? power.target : eff?.target || 'none';
  const targets = useMemo(() => { if (!sel) return null; if (power) return power.target === 'asset' ? b.assets.map(a => ({ asset: a.id })) : [{}]; return B.validTargets(content, b, iid); }, [sel, b.round, b.hand.length, b.controls.length, b.energy.cur]);
  const tAssets = new Set((targets || []).filter(t => t.asset).map(t => t.asset)); const tFids = new Set((targets || []).filter(t => t.fid).map(t => t.fid)); const tKids = new Set((targets || []).filter(t => t.kid).map(t => t.kid));
  const confirm = (target) => { if (power) { setSel(null); doAction({ type: 'POWER', target }); } else { const id = iid; setSel(null); doAction({ type: 'PLAY', iid: id, target }); } };
  const clickCard = (id) => {
    if (b.over || s.stage || b.ttx?.pending) return;
    if (s.tutorial && !tutAllows(s.tutorial, id)) { floater('Follow the coach', innerWidth / 2, innerHeight - 260, '#5ad1ff'); return; }
    const c = B.effCard(content, b, id); const cost = B.cardCost(content, b, id);
    if (c.unplayable || c.type === 'status') { floater('Unplayable', innerWidth / 2, innerHeight - 260, '#ffb02e'); sfx.error(); return; }
    if (cost > b.energy.cur) { floater('Not enough energy', innerWidth / 2, innerHeight - 260, '#ffb02e'); sfx.error(); return; }
    if (sel?.iid === id) { if ((c.target || 'none') === 'none') confirm({}); else setSel(null); return; }
    sfx.click(); setSel({ iid: id });
  };
  useEffect(() => {
    const f = (e) => { if (e.target.tagName === 'INPUT') return; if (e.key === 'Escape') { if (pop) { document.getElementById('chip-' + pop)?.focus(); setPop(null); } else if (sideOpen) setSideOpen(false); else setSel(null); } if ((e.key === 'e' || e.key === 'E') && !s.stage && !b.over && !b.ttx?.pending) doAction({ type: 'END_TURN' }); if (/^[1-9]$/.test(e.key)) { const id = b.hand[+e.key - 1]; if (id) clickCard(id); } if (e.key === 'Enter' && sel?.iid && tk === 'none') confirm({}); };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  const playable = b.hand.filter(id => { const c = B.effCard(content, b, id); return !c.unplayable && c.type !== 'status' && B.cardCost(content, b, id) <= b.energy.cur && B.validTargets(content, b, id).length; });
  const noMoves = playable.length === 0;
  const intent = B.intentView(content, b);
  const threatSummary = intentWardSummary(content, b, intent);
  const iward = threatSummary?.ward || null;   // S3 / Phase 2B: ward-vs-power diff chip on targeted asset
  const hotEdge = threatSummary?.edgeKey || null;
  const trajFrom = threatSummary?.trajectory?.from || null;

  // ── view
  const zones = []; for (const a of b.assets) { let z = zones.find(z => z.name === a.zone); if (!z) zones.push(z = { name: a.zone, assets: [] }); z.assets.push(a); }
  const resP = pct(b.res.cur, b.res.max), exP = pct(b.expo.cur, b.expo.max);
  const advc = adv.color || '#ff5470';
  const n = b.hand.length; const rounds = content.tuning.adversary.tiers[b.adv.tier].rounds;
  const intentAsset = intent?.asset;
  const dossier = () => store.set({ modal: { type: 'dossier', id: b.adv.id } });
  // one compact trait indicator on the adversary panel (traits change draws, energy, costs and bypass mid-fight); the tooltip lists them all
  const traits = b.adv.traits.filter(t => t.name);
  const traitTip = tip(html`<div style="width:280px">${traits.map(t => html`<h4>${t.name}</h4><p>${t.text}</p>${t.note ? html`<p class="dim">${t.note}</p>` : null}`)}</div>`);
  const hint = s.settings.hints;
  const playedStage = stage && stage.i >= 0 ? stage.plays[stage.i] : null;
  // no hover (touch): the preview follows the selection, so it opens on the first tap and closes on deselect, play or cancel
  const touch = matchMedia('(hover: none)').matches; const shown = sideOpen ? null : touch ? (iid || null) : preview;

  return html`<div class="battle" style=${`--advc:${advc}`}>
    <div class="scoreboard panel" role="region" aria-label="Battle scoreboard">
      <div class="sb-cell sb-round">
        <div class="sb-head">
          <span class="sb-lbl">${b.ttx ? 'Clock' : 'Round'}</span>
          <span class="clock">${b.ttx ? clock(b.round) : `${b.round} / ${rounds}`}</span>
          <span class="spacer"/>
          <button class="btn small ghost side-toggle" onClick=${() => setSideOpen(o => !o)} aria-expanded=${sideOpen}><${Icon} n="terminal"/>Feed</button>
        </div>
        ${b.ttx
          ? html`<div class="sb-sub">TTX · Score ${b.ttx.score}</div>`
          : html`<div class="round-pips" aria-hidden="true">${Array.from({ length: rounds }, (_, i) => html`<i class=${i + 1 < b.round ? 'done' : i + 1 === b.round ? 'now' : ''}/>`)}</div>`}
      </div>
      <div class="sb-cell sb-res">
        <div class="sb-head"><span class="sb-lbl">Resilience <small class="sb-hint">(Lose at 0)</small></span></div>
        <div id="res-bar" class=${cx('meter res', resP < 30 ? 'low' : resP < 60 ? 'mid' : '')} ...${tip('Resilience: you lose at 0')}><i style=${`width:${resP}%`}/><b>${b.res.cur} / ${b.res.max}</b></div>
      </div>
      <div class="sb-cell sb-goal">
        ${b.goal
          ? html`<${GoalMeter} b=${b} content=${content}/>`
          : html`<div class="sb-head"><span class="sb-lbl">Adversary Goal <small class="sb-hint">(They Win)</small></span></div><div class="sb-sub">${b.ttx ? 'Tabletop exercise' : 'Training scenario'}</div>`}
      </div>
      <div class="sb-cell sb-expo">
        <div class="sb-head"><span class="sb-lbl">Exposure <small class="sb-hint">(You Win)</small></span></div>
        <div class="meter expo seg" style="--seg:${100 / b.expo.max}%" ...${tip(`Exposure: fill to ${b.expo.max} to burn the adversary’s operation and win`)}><i style=${`width:${exP}%`}/><b>${b.expo.cur} / ${b.expo.max}</b></div>
      </div>
    </div>

    <div class="hud">
      <div class="panel hud-adv glow" style=${`--accent:${advc}`}>
        <button type="button" class="adv-open adv-sigil" aria-label=${'Open the dossier for ' + b.adv.name} onClick=${dossier} ...${tip(`Dossier: ${adv.role || ''}${adv.motive ? ' · ' + adv.motive : ''}. Click for procedures and sources.`)}><${Sigil} id=${b.adv.id} color=${advc} icon=${adv.icon || 'hood'}/></button>
        <div class="adv-info">
          <div class="adv-top"><button type="button" class="adv-open nm" aria-label=${'Open the dossier for ' + b.adv.name} onClick=${dossier}>${b.adv.name}</button><span class=${'tier-badge t' + b.adv.tier}>${content.tuning.adversary.tiers[b.adv.tier].name}</span>${traits.length ? html`<span class="trait" tabIndex="0" aria-label=${'Traits: ' + traits.map(t => t.name).join(', ')} ...${traitTip}><${Icon} n="sparkles"/><span class="tl">${traits[0].name}${traits.length > 1 ? ` +${traits.length - 1}` : ''}</span></span>` : null}</div>
          ${adv.role && html`<div class="sub">${adv.role}</div>`}
        </div>
      </div>
      <div class="panel hud-me hud-next">
        <div class=${cx('intent', intent?.level < 1 && 'hidden-intent')}>
          <${Icon} n=${TACTIC_ICON[intent?.tactic] || 'circle-help'} cls="lg"/>
          <div><div class="iv">${intent ? (intent.level >= 1 ? `${intent.tech} ${intent.name}` : 'Next move hidden') : 'No move planned'}</div>
          <small>${!intent ? '' : intent.level >= 1 ? `${tname(content, intent.tactic)}${intent.asset ? (intent.from ? ' · ' + (b.assets.find(a => a.id === intent.from)?.name || intent.from) : '') + ' → ' + (b.assets.find(a => a.id === intent.asset)?.name || intent.asset) : ''}${intent.level >= 3 ? ` · ${intent.stride} · power ${intent.power}` : ''}${intent.origin === 'baseline' ? ' · baseline tradecraft' : intent.origin === 'signature' ? ' · signature' : intent.origin === 'assessed' ? ' · assessed intent' : ''}` : `Tactic: ${tname(content, intent.tactic)}. Identify cards and relics reveal the technique, then the target.`}</small></div>
          <span class="spacer"/><div class="fid" ...${tip('Intel level: how much of the adversary’s next move you can see. Identify cards, relics and Assume Breach raise it.')}>${[1, 2, 3].map(i => html`<i class=${i <= (intent?.level || 0) ? 'on' : ''}/>`)}</div></div>
      </div>
    </div>

    <div class="field-wrap">
      <div class="field panel" ref=${fieldRef}>
        ${sel && html`<div class="target-banner">${power ? power.name : card.name}: ${tk === 'asset' ? 'choose an asset' : tk === 'foothold' ? 'choose a revealed foothold' : tk === 'control' ? 'choose a control to augment' : 'click the card again (or press Enter) to play'} <span class="kbd">Esc</span></div>`}
        <div class="field-inner" ref=${innerRef} style=${`transform:scale(${fit})`}>
        <svg class="links">${links.map(l => {
          const isHot = !!hotEdge && l.k === hotEdge;
          const flip = isHot && trajFrom && l.aId !== trajFrom;
          const p1 = flip ? l.b : l.a;
          const p2 = flip ? l.a : l.b;
          return html`<line x1=${p1.x} y1=${p1.y} x2=${p2.x} y2=${p2.y} class=${isHot ? 'hot' : ''}/>`;
        })}</svg>
        ${zones.map(z => html`<div class=${cx('zone', z.assets.length > 3 && 'two')}><h5>${z.name}</h5>${z.assets.map(a => html`<${AssetTile} a=${a} b=${b} content=${content} showHints=${hint} hit=${hit[a.id] && Date.now() - hit[a.id] < 600} targetable=${tAssets.has(a.id) && tk === 'asset'} untargetable=${sel && tk === 'asset' && !tAssets.has(a.id)} intent=${intentAsset === a.id && intent?.level >= 1} iward=${iward && iward.asset === a.id ? iward : null} onClick=${() => confirm({ asset: a.id })} targetFids=${tk === 'foothold' ? tFids : null} onFh=${(f) => tk === 'foothold' && tFids.has(f.id) && confirm({ fid: f.id })}/>`)}</div>`)}
        </div>
        ${tk === 'control' && html`<div style="position:absolute;bottom:8px;left:50%;transform:translateX(-50%);display:flex;gap:.5rem;z-index:30" class="panel"><span class="dim" style="padding:.4em .8em">Augment which control?</span>${b.controls.filter(k => tKids.has(k.kid)).map(k => html`<button class="btn small" onClick=${() => confirm({ kid: k.kid })}>${content.cards[k.card].name} @ ${b.assets.find(a => a.id === k.asset).name}</button>`)}${!tKids.size && html`<span class="bad" style="padding:.4em .8em">No compatible control deployed.</span>`}</div>`}
      </div>
      <div class=${cx('side-scrim', sideOpen && 'open')} onClick=${() => setSideOpen(false)} aria-hidden="true"/>
      <div class=${cx('side', sideOpen && 'open')}>
        <div class="side-head"><span>Feed</span><button class="iconbtn" aria-label="Close feed" onClick=${() => setSideOpen(false)}><${Icon} n="x"/></button></div>
        <div class="panel" style="flex:1;min-height:0;display:flex;flex-direction:column"><div class="panel-h"><${Icon} n="terminal"/>SOC feed</div><div class="log" ref=${logRef}>${log.map(l => html`<div class=${l.cls}><span class="t">${l.t}</span>${l.text} ${(l.refs || []).slice(0, 1).map(r => html`<${RefLink} r=${r} label="↗"/>`)}</div>`)}</div></div>
      </div>
    </div>

    ${shown && b.cards[shown] && (() => {
      const pd = content.cards[b.cards[shown].id];
      const pc = B.cardCost(content, b, shown);
      const pbase = B.effCard(content, b, shown).cost;
      const pSoar = !!b.soarCascade && pd.fn === 'respond';
      return html`<div class=${cx('card-preview', touch && 'sheet')} aria-hidden="true"><${Card} content=${content} def=${pd} ml=${b.cards[shown].ml} mods=${b.cards[shown].mods} iid=${shown} cost=${pc} discounted=${pc < pbase || pSoar} tiltOn=${false} cls=${cx('big-preview', pSoar && 'soar-armed')}>${pSoar && html`<div class="soar-badge">⚡ SOAR · 0 · NO PERSISTENCE</div>`}</${Card}></div>`;
    })()}
    <div class="bottom">
      <div class="deckcol" ref=${popRef}>
        <div class="pile" ...${tip(`Draw pile: ${b.draw.length} left. Discard: ${b.discard.length}. The discard is reshuffled when the draw pile runs out.`)}>Deck<div class="stack"><i/><b>${b.draw.length}</b></div><span class="dimmer">${b.discard.length} discard</span></div>
        <div class="chips">
          <div class="chip-wrap">
            <button id="chip-pol" type="button" class=${cx('chip-btn', pop === 'pol' && 'on')} aria-expanded=${pop === 'pol' ? 'true' : 'false'} aria-controls="pop-pol" aria-label=${`Policies ${b.policies.length} of ${content.tuning.battle.policySlots}`} onClick=${() => setPop(p => p === 'pol' ? null : 'pol')}><${Icon} n="scroll-text"/><span class="chip-t">Policies</span><b>${b.policies.length}/${content.tuning.battle.policySlots}</b></button>
            ${pop === 'pol' && html`<div id="pop-pol" class="pop" role="region" aria-label="Enacted policies"><div class="pop-h">Policies ${b.policies.length}/${content.tuning.battle.policySlots}</div>${b.policies.map(p => html`<div class="pop-item"><${CardTip} content=${content} def=${content.cards[p.id]} ml=${p.ml}/></div>`)}${!b.policies.length && html`<p class="dimmer pop-empty">Policies you enact stay in force.</p>`}</div>`}
          </div>
          <div class="chip-wrap">
            <button id="chip-relic" type="button" class=${cx('chip-btn', pop === 'relic' && 'on')} aria-expanded=${pop === 'relic' ? 'true' : 'false'} aria-controls="pop-relic" aria-label=${`Relics ${run.relics.length}`} onClick=${() => setPop(p => p === 'relic' ? null : 'relic')}><${Icon} n="gem"/><span class="chip-t">Relics</span><b>${run.relics.length}</b></button>
            ${pop === 'relic' && html`<div id="pop-relic" class="pop" role="region" aria-label="Relics you hold"><div class="pop-h">Relics ${run.relics.length}</div>${run.relics.map(id => { const r = content.relics[id]; return html`<div class="pop-item pop-relic"><span class="relic" ...${tip(html`<div style="width:260px"><h4>${r.name}</h4><p>${r.desc}</p><p class="dim">${r.lesson}</p><${Refs} list=${r.refs}/></div>`)}><${Icon} n=${r.icon}/></span><div><b>${r.name}</b><div class="dim">${r.desc}</div></div></div>`; })}${!run.relics.length && html`<p class="dimmer pop-empty">No relics yet.</p>`}</div>`}
          </div>
        </div>
      </div>
      <div class="hand" tabindex="0" role="group" aria-label="Your hand">${b.hand.map((id, i) => {
        const d = content.cards[b.cards[id].id];
        const effCard = B.effCard(content, b, id);
        const c = B.cardCost(content, b, id);
        const base = effCard.cost;
        const soarArmed = !!b.soarCascade && d.fn === 'respond';
        const ok = !effCard.unplayable && effCard.type !== 'status' && c <= b.energy.cur;
        const canRetain = !effCard.unplayable && effCard.type !== 'status';
        const isPinned = b.retainIid === id;
        const rot = (i - (n - 1) / 2) * Math.min(4, 22 / Math.max(n, 1));
        const lift = Math.abs(i - (n - 1) / 2) ** 2 * 1.6;
        return html`<div key=${id} class=${cx('hand-slot', isPinned && 'retained')} style=${{ '--rot': rot + 'deg', '--lift': lift + 'px' }}><${Card} content=${content} def=${d} ml=${b.cards[id].ml} cost=${c} discounted=${c < base || soarArmed} playable=${ok} unaffordable=${!ok} selected=${sel?.iid === id} onClick=${() => clickCard(id)} onContext=${(e) => { e.preventDefault(); setInspect(id); }} onEnter=${() => setPreview(id)} onLeaveCb=${() => setPreview(p => (p === id ? null : p))} cls=${cx('deal', soarArmed && 'soar-armed', isPinned && 'retained')} i=${i} iid=${id}>${soarArmed && html`<div class="soar-badge" title="SOAR Cascade armed: 0 Energy and strips Persistence">⚡ SOAR · 0</div>`}</${Card}>${canRetain && html`<button type="button" class=${cx('pin-btn', isPinned && 'on')} aria-pressed=${isPinned ? 'true' : 'false'} aria-label=${isPinned ? `Unpin ${d.name} from next round` : `Pin ${d.name} to keep for next round`} title=${isPinned ? 'Pinned: stays in hand next round (click to unpin)' : 'Retain 1: pin this card to keep it next round'} disabled=${!!s.stage || b.over || !!b.ttx?.pending || !!s.tutorial} onMouseDown=${(e) => e.stopPropagation()} onClick=${(e) => { e.stopPropagation(); doAction({ type: 'RETAIN', iid: id }); }}><${Icon} n=${isPinned ? 'lock' : 'lock-open'}/><span>${isPinned ? 'Pinned' : 'Pin 1'}</span></button>`}</div>`;
      })}</div>
      <div class="energy-wrap"><div class=${cx('energy', b.energy.cur === 0 && 'empty')} ...${tip('Energy: spent to play cards. Resets each round.')}>${b.energy.cur}<small>/ ${b.energy.max}</small></div>
        ${b.doctrine && html`<div class="power"><button ...${tip(content.doctrines[b.doctrine].power.text)} class=${cx('btn small violet', sel?.power && 'pulse')} disabled=${b.powerUsed || b.energy.cur < content.doctrines[b.doctrine].power.cost || !!s.stage} onClick=${() => { if (sel?.power) setSel(null); else { const p = content.doctrines[b.doctrine].power; if (p.target === 'none') doAction({ type: 'POWER', target: {} }); else setSel({ power: true }); } }}><${Icon} n=${content.doctrines[b.doctrine].icon}/>${content.doctrines[b.doctrine].power.name} · ${content.doctrines[b.doctrine].power.cost}</button></div>`}
        <button class=${cx('btn good big', noMoves && !s.stage && 'pulse')} disabled=${!!s.stage || b.over || !!b.ttx?.pending} onClick=${() => doAction({ type: 'END_TURN' })}>End turn <span class="kbd">E</span></button></div>
    </div>

    ${stage && html`<div class="adv-stage">${playedStage ? html`<${AdvPlay} key=${stage.i} p=${playedStage} content=${content} b=${b} advc=${advc} intel=${b.intel}/>` : html`<div class="adv-play"><div class="kicker">${b.adv.name.toUpperCase()}</div><h3>is acting…</h3></div>`}</div>`}
    ${b.ttx?.pending && !b.over && html`<${DecisionModal} d=${b.ttx.pending} content=${content} onChoose=${(c) => doAction({ type: 'DECIDE', choice: c })} b=${b}/>`}
    ${hold && b.over && html`<${BattleEnd} b=${b} content=${content} run=${run}/>`}
    ${inspect && html`<${Modal} onClose=${() => setInspect(null)}><div class="row" style="gap:1.5rem;align-items:flex-start;flex-wrap:wrap;justify-content:center"><${Card} content=${content} def=${content.cards[b.cards[inspect].id]} ml=${b.cards[inspect].ml} mods=${b.cards[inspect].mods} iid=${inspect} cls="big" tiltOn=${false}/><div style="flex:1;min-width:240px"><${CardTip} content=${content} def=${content.cards[b.cards[inspect].id]} ml=${b.cards[inspect].ml} mods=${b.cards[inspect].mods || []}/></div></div><//>`}
  </div>`;
}

function AdvPlay({ p, content, b, advc, intel }) {
  const e = p.play; const known = p.outcome !== 'unseen' || intel >= 1;
  const t = content.techs[e.tech];
  return html`<div class="adv-play" style=${`--advc:${advc}`}>
    <div class="kicker">${b.adv.name.toUpperCase()} · ${known ? (content.tactics[e.tactic]?.name || e.tactic) : 'UNKNOWN ACTIVITY'}</div>
    <h3>${known ? e.name : '???'}</h3><div class="tid">${known ? e.tech : ''} ${known && e.asset ? '→ ' + (b.assets.find(a => a.id === e.asset)?.name || '') : ''}</div>
    <div class=${cx('out', p.outcome)}>${p.outcome === 'blocked' ? 'BLOCKED' : p.outcome === 'landed' ? 'IT LANDS' : 'NO ALERT RAISED'}</div>
    ${p.outcome === 'blocked' && html`<div class="why">Ward ${p.ward}: ${whySummary(content, p.why)}</div>`}
    ${p.outcome === 'unseen' && html`<div class="why dim">${known ? 'The attempt succeeded quietly. Detection, intel and dwell-time noise are how you find it.' : 'Nothing you can see changed.'}</div>`}
    ${known && t && html`<div class="why dim" style="margin-top:.4rem">${t.n}</div>`}
  </div>`;
}

function DecisionModal({ d, content, onChoose, b }) {
  const inj = b.ttx.injects.find(i => i.id === d.inject);
  return html`<div class="modal-back"><div class="modal panel glow rise" style="max-width:760px"><div class="kicker" style="font-family:var(--font-display);letter-spacing:.25em;color:var(--warn);font-size:.75rem">${inj?.at || ''} · ${inj?.kind?.toUpperCase() || 'INJECT'}</div><h2>${inj?.title}</h2><p>${inj?.text}</p><h4 class="dim" style="margin:.8rem 0 .4rem">${d.prompt}</h4><div class="col">${d.choices.map(c => html`<button class="btn" style="text-transform:none;letter-spacing:0;font-family:var(--font-ui);justify-content:flex-start;text-align:left" onClick=${() => onChoose(c.id)}>${c.label}</button>`)}</div></div></div>`;
}

function BattleEnd({ b, content, run }) {
  const r = b.result; const adv = content.adversaryMeta[b.adv.id] || {};
  const next = run.phase;
  return html`<div class="modal-back" style="z-index:600;background:rgba(3,5,12,.6)"><div class="modal panel glow rise center" style="max-width:640px"><div class=${'tier-badge t' + b.adv.tier}>${b.adv.name}</div><h2 class="verdict-h" style=${`font-size:2.2rem;color:${r.won ? 'var(--good)' : '#ff5470'}`}><${Decrypt} text=${r.won ? (r.how === 'evicted' ? 'Adversary evicted' : 'Operation contained') : 'Breach'} ms=${700}/></h2>
    <div class="statgrid" style="margin:1rem 0"><div class="stat"><b><${Count} to=${r.rounds}/></b><span>Rounds</span></div><div class="stat"><b><${Count} to=${r.evictions} delay=${120}/></b><span>Evictions</span></div><div class="stat"><b><${Count} to=${r.blocked} delay=${240}/></b><span>Blocked</span></div><div class="stat"><b><${Count} to=${r.resLost} delay=${360}/></b><span>Resilience lost</span></div></div>
    ${r.debt > 0 && html`<p class="warn">⚠ Quantum debt: ${r.debt} Resilience will be lost to future decryption of stolen data. Post-quantum hybrid crypto would have prevented it.</p>`}
    <button class="btn primary big" onClick=${() => { store.set({ holdBattle: false }); sfx.click(); }}>${r.won ? 'Debrief' : 'See what happened'}</button></div></div>`;
}

function GoalMeter({ b, content }) {
  const G = b.goal, d = content.tuning.goals[G.kind]; const pct = Math.min(100, Math.round(100 * G.prog / G.need));
  return html`<div class=${cx('goalbar', pct >= 60 && 'hot', pct >= 85 && 'crit')} role="meter" aria-label=${'Adversary goal: ' + d.name} aria-valuemin="0" aria-valuemax=${G.need} aria-valuenow=${+G.prog.toFixed(1)} ...${tip(`${d.name} (They Win at ${G.need}): ${d.how} ${d.blurb}`)}>
    <div class="sb-head"><span class="sb-lbl"><${Icon} n=${d.icon}/>${d.name} <small class="sb-hint">(They Win)</small></span></div>
    <div class="meter goal"><i style=${`width:${pct}%`}/><b>${+G.prog.toFixed(1)} / ${G.need}</b></div>
  </div>`;
}
