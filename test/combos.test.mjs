import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadContent } from '../scripts/lib/load.mjs';
import { starterDeck } from '../scripts/lib/bot.mjs';
import * as B from '../engine/battle.js';
import * as R from '../engine/run.js';

const baseContent = loadContent('enterprise', [], { allAdversaries: true });

function withTestCards(extraCards = {}) {
  return {
    ...baseContent,
    cards: { ...baseContent.cards, ...extraCards },
  };
}

function freshBattle(content = baseContent, adv = 'G0102', tier = 2, doctrine = 'architect', seed = 'combo-unit') {
  const d = content.doctrines[doctrine];
  return B.newBattle(content, {
    seed,
    deck: starterDeck(content, doctrine),
    adversary: { id: adv, tier },
    resilience: { cur: 40, max: 40 },
    relics: [d.relic],
    doctrine,
  });
}

// ───────────────────────────── Zero Trust Triad ─────────────────────────────

test('Zero Trust Triad triggers once per round per asset on blocked attack, grants +1 Exposure and draws 1 card (with reshuffle)', () => {
  const content = withTestCards({
    't.respond.ctrl': {
      id: 't.respond.ctrl',
      name: 'Automated Containment Control',
      type: 'control',
      fn: 'respond',
      prop: 'spoofing',
      stride: 'S',
      cost: 1,
      target: 'asset',
      ward: { S: 1 },
    },
  });

  const b = freshBattle(content);
  b.hand = [];
  b.draw = [];
  b.discard = ['c0', 'c1'];
  b.cards.c0 = { id: 'c.protect.spoofing', ml: 1 };
  b.cards.c1 = { id: 'c.detect.spoofing', ml: 1 };
  b.cards.p1 = { id: 'c.protect.spoofing', ml: 1 };
  b.cards.d1 = { id: 'c.detect.spoofing', ml: 1 };
  b.cards.r1 = { id: 't.respond.ctrl', ml: 1 };
  b.cards.p2 = { id: 'c.protect.spoofing', ml: 1 };
  b.cards.d2 = { id: 'c.detect.spoofing', ml: 1 };
  b.cards.r2 = { id: 't.respond.ctrl', ml: 1 };
  b.hand.push('p1', 'd1', 'r1', 'p2', 'd2', 'r2');
  b.energy.cur = 20;

  // Deploy protect + detect + respond controls on mail and ws
  B.playCard(content, b, 'p1', { asset: 'mail' });
  B.playCard(content, b, 'd1', { asset: 'mail' });
  B.playCard(content, b, 'r1', { asset: 'mail' });
  B.playCard(content, b, 'p2', { asset: 'ws' });
  B.playCard(content, b, 'd2', { asset: 'ws' });
  B.playCard(content, b, 'r2', { asset: 'ws' });

  // Give adversary 3 disable attacks (2 can target mail/ws, ward >= power so all are blocked)
  b.adv.cards = {
    a0: { uid: 'a0', id: 'T1562', name: 'Impair Defenses', tactic: 'defense-evasion', kind: 'disable', stride: 'S', cost: 0, power: 2, stealth: 1, mit: [], ev: 1, sig: false, remote: false },
    a1: { uid: 'a1', id: 'T1562.001', name: 'Disable Tools', tactic: 'defense-evasion', kind: 'disable', stride: 'S', cost: 0, power: 2, stealth: 1, mit: [], ev: 1, sig: false, remote: false },
    a2: { uid: 'a2', id: 'T1562.004', name: 'Disable Firewall', tactic: 'defense-evasion', kind: 'disable', stride: 'S', cost: 0, power: 2, stealth: 1, mit: [], ev: 1, sig: false, remote: false },
  };
  b.adv.draw = [];
  b.adv.discard = [];
  b.adv.hand = ['a0', 'a1', 'a2'];
  // Plant revealed/hidden footholds on mail and ws so adversary can attempt disable on each
  b.footholds.push(
    { id: 'fm', asset: 'mail', tech: 'T1078', name: 'Valid Accounts', tactic: 'initial-access', kind: 'breach', stride: 'S', stealth: 1, grip: 1, revealed: false, persistent: false, c2: false, privileged: false, born: 1, mit: [] },
    { id: 'fw', asset: 'ws', tech: 'T1078', name: 'Valid Accounts', tactic: 'initial-access', kind: 'breach', stride: 'S', stealth: 1, grip: 1, revealed: false, persistent: false, c2: false, privileged: false, born: 1, mit: [] },
  );
  b.adv.intent = { uid: 'a0', asset: null, fid: 'fm' };
  // Make sure only mail and ws are exposed so adversary hits them
  for (const a of b.assets) a.exposed = (a.id === 'mail' || a.id === 'ws');
  // Seed draw/discard cleanly before endTurn: endTurn discards hand, then adv plays
  b.draw = [];
  b.discard = [];
  b.hand = [];
  // Put 2 cards in discard so reshuffle must happen when Zero Trust Triad draws during adversary turn
  b.discard = ['c0', 'c1'];

  const expoBefore = b.expo.cur;
  const evs = B.battleAction(content, b, { type: 'END_TURN' });

  const combos = evs.filter(e => e.t === 'combo' && e.id === 'zero_trust_triad');
  // At most once per asset per round: 1 for mail, 1 for ws (if adversary attacked both)
  const blockedMail = evs.filter(e => e.t === 'blocked' && e.asset === 'mail').length;
  const blockedWs = evs.filter(e => e.t === 'blocked' && e.asset === 'ws').length;
  assert.ok(blockedMail >= 1 || blockedWs >= 1, 'at least one blocked attack on triad asset');
  assert.equal(combos.filter(e => e.asset === 'mail').length, blockedMail > 0 ? 1 : 0);
  assert.equal(combos.filter(e => e.asset === 'ws').length, blockedWs > 0 ? 1 : 0);

  for (const c of combos) {
    assert.deepEqual(c, {
      t: 'combo',
      id: 'zero_trust_triad',
      name: 'Zero Trust Triad',
      asset: c.asset,
      note: 'Auto-Containment: +1 Exposure, draw 1',
    });
  }

  // Exposure gained: +1 per blocked + +1 per triad combo (+ any monitor reveals at round 2 start)
  const totalBlocked = evs.filter(e => e.t === 'blocked').length;
  const totalReveals = evs.filter(e => e.t === 'reveal').length;
  assert.equal(b.expo.cur, Math.min(b.expo.max, expoBefore + totalBlocked + totalReveals + combos.length));

  // Reshuffle occurred and extra card(s) were drawn (hand has round-start draw + combo draw, capped at 10)
  assert.ok(evs.some(e => e.t === 'reshuffle'), 'combo draw respects deck/discard reshuffle');
  assert.ok(evs.filter(e => e.t === 'draw').length >= combos.length);
});

test('Zero Trust Triad does not trigger when a triad control is missing or disabled, and resets on startRound', () => {
  const content = withTestCards({
    't.respond.ctrl': {
      id: 't.respond.ctrl',
      name: 'Automated Containment Control',
      type: 'control',
      fn: 'respond',
      prop: 'spoofing',
      stride: 'S',
      cost: 1,
      target: 'asset',
      ward: { S: 2 },
    },
  });
  const b = freshBattle(content);
  b.cards.p1 = { id: 'c.protect.spoofing', ml: 1 };
  b.cards.d1 = { id: 'c.detect.spoofing', ml: 1 };
  b.cards.r1 = { id: 't.respond.ctrl', ml: 1 };
  b.hand = ['p1', 'd1', 'r1'];
  b.energy.cur = 10;
  B.playCard(content, b, 'p1', { asset: 'mail' });
  B.playCard(content, b, 'd1', { asset: 'mail' });
  B.playCard(content, b, 'r1', { asset: 'mail' });

  // Disable the respond control: triad should NOT fire
  const respondCtrl = b.controls.find(k => k.card === 't.respond.ctrl');
  respondCtrl.disabledBy = 'f99';
  b.footholds.push({ id: 'fm', asset: 'mail', tech: 'T1078', name: 'Valid Accounts', tactic: 'initial-access', kind: 'breach', stride: 'S', stealth: 1, grip: 1, revealed: false, persistent: false, c2: false, privileged: false, born: 1, mit: [] });
  b.adv.cards = {
    a0: { uid: 'a0', id: 'T1562', name: 'Impair Defenses', tactic: 'defense-evasion', kind: 'disable', stride: 'S', cost: 0, power: 1, stealth: 1, mit: [], ev: 1, sig: false, remote: false },
  };
  b.adv.draw = []; b.adv.discard = []; b.adv.hand = ['a0'];
  b.adv.intent = { uid: 'a0', asset: null, fid: 'fm' };

  const evs1 = B.battleAction(content, b, { type: 'END_TURN' });
  assert.equal(evs1.filter(e => e.t === 'combo' && e.id === 'zero_trust_triad').length, 0);

  // Restore respond control in round 2 and block again -> should trigger in round 2
  respondCtrl.disabledBy = null;
  b.adv.cards.a0 = { uid: 'a0', id: 'T1562', name: 'Impair Defenses', tactic: 'defense-evasion', kind: 'disable', stride: 'S', cost: 0, power: 1, stealth: 1, mit: [], ev: 1, sig: false, remote: false };
  b.adv.draw = []; b.adv.discard = []; b.adv.hand = ['a0'];
  b.adv.intent = { uid: 'a0', asset: null, fid: 'fm' };
  const evs2 = B.battleAction(content, b, { type: 'END_TURN' });
  assert.equal(evs2.filter(e => e.t === 'combo' && e.id === 'zero_trust_triad' && e.asset === 'mail').length, 1);
});

// ───────────────────────────── SOAR Cascade ─────────────────────────────

test('SOAR Cascade arms on detect card, discounts respond card to 0 energy, strips persistence, and resets properly', () => {
  const b = freshBattle(baseContent);
  b.cards.det = { id: 'c.detect.spoofing', ml: 1 };
  b.cards.det2 = { id: 'x.threathunt', ml: 1 };
  b.cards.res1 = { id: 'c.respond.repudiation', ml: 1 }; // cost 2, target: foothold, evict: 2
  b.cards.res2 = { id: 'c.respond.spoofing', ml: 1 };    // cost 1, target: foothold, evict: 2
  b.cards.prot = { id: 'c.protect.spoofing', ml: 1 };    // cost 2, non-respond

  // Foothold with persistence and high grip (grip 3 so first evict reduces grip without killing it, AND second test evicts directly)
  const f1 = { id: 'f1', asset: 'mail', tech: 'T1078', name: 'Valid Accounts', tactic: 'initial-access', kind: 'breach', stride: 'S', stealth: 1, grip: 2, revealed: true, persistent: true, c2: false, privileged: false, born: 1, mit: [] };
  b.footholds.push(f1);

  b.hand = ['det', 'det2', 'res1', 'res2', 'prot'];
  b.energy.cur = 2; // exactly enough to play det (cost 2), leaving 0 energy for res1!

  assert.equal(b.soarCascade, false);
  assert.equal(B.cardCost(baseContent, b, 'res1'), 2);

  // Play detect card -> arms soarCascade
  B.playCard(baseContent, b, 'det', { asset: 'mail' });
  assert.equal(b.energy.cur, 0);
  assert.equal(b.soarCascade, true);

  // cardCost returns 0 for respond cards, unchanged for protect cards
  assert.equal(B.cardCost(baseContent, b, 'res1'), 0);
  assert.equal(B.cardCost(baseContent, b, 'res2'), 0);
  assert.equal(B.cardCost(baseContent, b, 'prot'), 2);

  // Play respond card at 0 energy -> strips persistence, prevents ghost return, consumes flag, emits combo
  const evs = B.battleAction(baseContent, b, { type: 'PLAY', iid: 'res1', target: { fid: 'f1' } });
  assert.equal(b.energy.cur, 0);
  assert.equal(b.soarCascade, false);
  assert.equal(b.ghosts.length, 0, 'persistence stripped so no ghost queued on eviction');
  assert.equal(evs.some(e => e.t === 'persists'), false);
  const combo = evs.find(e => e.t === 'combo' && e.id === 'soar_cascade');
  assert.deepEqual(combo, {
    t: 'combo',
    id: 'soar_cascade',
    name: 'SOAR Cascade',
    card: 'c.respond.repudiation',
    note: '0 Energy + stripped Persistence',
  });

  // Consumed once per turn: playing a second detect card this turn does NOT re-arm soarCascade
  b.energy.cur = 3;
  B.playCard(baseContent, b, 'det2', {});
  assert.equal(b.soarCascade, false);
  assert.equal(B.cardCost(baseContent, b, 'res2'), 1);

  // Next round resets so detect can arm soarCascade again, and unused soarCascade resets at startRound
  b.adv.hand = []; b.adv.draw = []; b.adv.discard = []; b.adv.intent = null;
  B.battleAction(baseContent, b, { type: 'END_TURN' });
  assert.equal(b.round, 2);
  assert.equal(b.soarCascade, false);
  b.cards.detR2 = { id: 'x.threathunt', ml: 1 };
  b.hand.push('detR2');
  b.energy.cur = 5;
  B.playCard(baseContent, b, 'detR2', {});
  assert.equal(b.soarCascade, true);

  // Ending turn without using soarCascade resets it at next startRound
  B.battleAction(baseContent, b, { type: 'END_TURN' });
  assert.equal(b.round, 3);
  assert.equal(b.soarCascade, false);
});

test('SOAR Cascade does not consume discountFirst relic (r.runbooks) when discounting respond to 0', () => {
  const b = B.newBattle(baseContent, {
    seed: 'combo-runbooks',
    deck: starterDeck(baseContent, 'architect'),
    adversary: { id: 'G0102', tier: 2 },
    resilience: { cur: 40, max: 40 },
    relics: ['r.runbooks'],
    doctrine: 'architect',
  });
  b.cards.det = { id: 'x.threathunt', ml: 1 };
  b.cards.res1 = { id: 'c.respond.repudiation', ml: 1 }; // cost 2
  b.cards.res2 = { id: 'c.respond.repudiation', ml: 1 }; // cost 2 -> discounted to 1 by r.runbooks after soarCascade
  b.footholds.push(
    { id: 'f1', asset: 'mail', tech: 'T1078', name: 'Valid Accounts', tactic: 'initial-access', kind: 'breach', stride: 'S', stealth: 1, grip: 2, revealed: true, persistent: true, c2: false, privileged: false, born: 1, mit: [] },
    { id: 'f2', asset: 'ws', tech: 'T1078', name: 'Valid Accounts', tactic: 'initial-access', kind: 'breach', stride: 'S', stealth: 1, grip: 2, revealed: true, persistent: false, c2: false, privileged: false, born: 1, mit: [] },
  );
  b.hand = ['det', 'res1', 'res2'];
  b.energy.cur = 3;

  B.playCard(baseContent, b, 'det', {});
  assert.equal(B.cardCost(baseContent, b, 'res1'), 0);
  B.playCard(baseContent, b, 'res1', { fid: 'f1' });
  assert.equal(b.discountUsed, false);
  assert.equal(B.cardCost(baseContent, b, 'res2'), 1);
  B.playCard(baseContent, b, 'res2', { fid: 'f2' });
  assert.equal(b.energy.cur, 0);
  assert.equal(b.discountUsed, true);
});

test('SOAR Cascade strips persistence even when foothold survives with remaining grip and on evictPrivileged', () => {
  const b = freshBattle(baseContent);
  const f1 = { id: 'f1', asset: 'mail', tech: 'T1078', name: 'Valid Accounts', tactic: 'initial-access', kind: 'breach', stride: 'S', stealth: 1, grip: 4, revealed: true, persistent: true, c2: false, privileged: false, born: 1, mit: [] };
  const f2 = { id: 'f2', asset: 'ws', tech: 'T1068', name: 'Priv Esc', tactic: 'privilege-escalation', kind: 'escalate', stride: 'E', stealth: 1, grip: 2, revealed: true, persistent: true, c2: false, privileged: true, born: 1, mit: [] };
  b.footholds.push(f1, f2);
  b.cards.det = { id: 'x.threathunt', ml: 1 };
  b.cards.res = { id: 'c.respond.spoofing', ml: 1 };
  b.hand = ['det', 'res'];
  b.energy.cur = 5;

  B.playCard(baseContent, b, 'det', {});
  B.playCard(baseContent, b, 'res', { fid: 'f1' });
  assert.equal(f1.grip, 2);
  assert.equal(f1.persistent, false);

  // Next round, test purge via x.killswitch on ws
  b.adv.hand = []; b.adv.draw = []; b.adv.discard = []; b.adv.intent = null;
  B.battleAction(baseContent, b, { type: 'END_TURN' });
  b.cards.det2 = { id: 'x.threathunt', ml: 1 };
  b.cards.resPurge = { id: 'x.killswitch', ml: 1 };
  b.hand.push('det2', 'resPurge');
  b.energy.cur = 5;
  B.playCard(baseContent, b, 'det2', {});
  B.playCard(baseContent, b, 'resPurge', { asset: 'ws' });
  assert.equal(b.footholds.some(x => x.id === 'f2'), false);
  assert.equal(b.ghosts.length, 0);
});

// ───────────────────────────── Immutable Recovery Loop ─────────────────────────────

test('Immutable Recovery Loop reduces strike damage by 2 (min 0), deals +2 Exposure, once per round', () => {
  const b = freshBattle(baseContent, 'G0102', 2, 'architect', 'imm-1');
  // Deploy recover control on backup asset
  b.cards.rec = { id: 'c.recover.dos', ml: 1 };
  b.hand = ['rec'];
  b.energy.cur = 5;
  B.playCard(baseContent, b, 'rec', { asset: 'backup' });

  const target = b.assets.find(a => a.id === 'ws');
  const hpBefore = target.hp;
  const resBefore = b.res.cur;
  const expoBefore = b.expo.cur;

  // Two strike cards in adversary hand targeting ws (power 4 and power 3)
  b.footholds.push({ id: 'f1', asset: 'ws', tech: 'T1486', name: 'Impact', tactic: 'impact', kind: 'strike', stride: 'D', stealth: 1, grip: 1, revealed: true, privileged: true, c2: false, persistent: false, born: 1, mit: [] });
  b.adv.cards = {
    s1: { uid: 's1', id: 'T1486', name: 'Data Encrypted for Impact', tactic: 'impact', kind: 'strike', stride: 'D', cost: 0, power: 4, stealth: 0, mit: [], ev: 1, sig: false, remote: false },
    s2: { uid: 's2', id: 'T1485', name: 'Data Destruction', tactic: 'impact', kind: 'strike', stride: 'D', cost: 0, power: 3, stealth: 0, mit: [], ev: 1, sig: false, remote: false },
  };
  b.adv.draw = []; b.adv.discard = []; b.adv.hand = ['s1', 's2'];
  b.adv.intent = { uid: 's1', asset: 'ws', fid: 'f1' };

  const evs = B.battleAction(baseContent, b, { type: 'END_TURN' });
  const combos = evs.filter(e => e.t === 'combo' && e.id === 'immutable_recovery');
  assert.equal(combos.length, 1, 'triggers at most once per round');
  assert.deepEqual(combos[0], {
    t: 'combo',
    id: 'immutable_recovery',
    name: 'Immutable Recovery Loop',
    asset: 'ws',
    note: '-2 strike damage, +2 Exposure',
  });

  // First strike (4 -> 2 dmg) + second strike (3 -> 3 dmg) = 5 total asset damage
  assert.equal(hpBefore - target.hp, 5);
  // Resilience lost: ceil(2/2) + ceil(3/2) = 1 + 2 = 3
  assert.equal(resBefore - b.res.cur, 3);
  // Exposure gained: +2
  assert.equal(b.expo.cur, expoBefore + 2);
});

test('Immutable Recovery Loop clamps reduced damage to 0, ignores down backup, and resets next round', () => {
  const b = freshBattle(baseContent, 'G0102', 2, 'architect', 'imm-2');
  // Put recover control directly on targeted asset while backup is standing (no control on backup)
  b.cards.rec = { id: 'c.recover.dos', ml: 1 };
  b.hand = ['rec'];
  b.energy.cur = 5;
  B.playCard(baseContent, b, 'rec', { asset: 'ws' });

  const ws = b.assets.find(a => a.id === 'ws');
  const backup = b.assets.find(a => a.id === 'backup');
  assert.equal(backup.kind, 'backup');
  assert.equal(backup.down, false);

  const hpBefore = ws.hp;
  const expoBefore = b.expo.cur;

  // Strike with power 2 (against 1 ward from c.recover.dos M1053 -> raw dmg 1 -> reduced by 2 -> clamped to 0)
  b.footholds.push({ id: 'f1', asset: 'ws', tech: 'T1485', name: 'Destruction', tactic: 'impact', kind: 'strike', stride: 'D', stealth: 1, grip: 1, revealed: true, privileged: true, c2: false, persistent: false, born: 1, mit: [] });
  b.adv.cards = {
    s1: { uid: 's1', id: 'T1485', name: 'Data Destruction', tactic: 'impact', kind: 'strike', stride: 'D', cost: 0, power: 2, stealth: 0, mit: ['M1053'], ev: 1, sig: false, remote: false },
  };
  b.adv.draw = []; b.adv.discard = []; b.adv.hand = ['s1'];
  b.adv.intent = { uid: 's1', asset: 'ws', fid: 'f1' };

  const evs1 = B.battleAction(baseContent, b, { type: 'END_TURN' });
  assert.equal(evs1.filter(e => e.t === 'combo' && e.id === 'immutable_recovery').length, 1);
  assert.equal(ws.hp, hpBefore, 'damage clamped to 0');
  assert.equal(b.expo.cur, expoBefore + 2);

  // Now mark backup down -> combo must NOT trigger in round 2 (power 3 - 1 CTID ward = 2 dmg)
  backup.down = true;
  b.adv.cards.s1 = { uid: 's1', id: 'T1485', name: 'Data Destruction', tactic: 'impact', kind: 'strike', stride: 'D', cost: 0, power: 3, stealth: 0, mit: [], ev: 1, sig: false, remote: false };
  b.adv.draw = []; b.adv.discard = []; b.adv.hand = ['s1'];
  b.adv.intent = { uid: 's1', asset: 'ws', fid: 'f1' };

  const expoRound2 = b.expo.cur;
  const evs2 = B.battleAction(baseContent, b, { type: 'END_TURN' });
  assert.equal(evs2.filter(e => e.t === 'combo' && e.id === 'immutable_recovery').length, 0);
  assert.equal(ws.hp, hpBefore - 2);
  assert.equal(b.expo.cur, expoRound2);

  // Restore backup in round 3 -> combo triggers again on next round reset
  backup.down = false;
  b.adv.cards.s1 = { uid: 's1', id: 'T1485', name: 'Data Destruction', tactic: 'impact', kind: 'strike', stride: 'D', cost: 0, power: 3, stealth: 0, mit: [], ev: 1, sig: false, remote: false };
  b.adv.draw = []; b.adv.discard = []; b.adv.hand = ['s1'];
  b.adv.intent = { uid: 's1', asset: 'ws', fid: 'f1' };
  const evs3 = B.battleAction(baseContent, b, { type: 'END_TURN' });
  assert.equal(evs3.filter(e => e.t === 'combo' && e.id === 'immutable_recovery').length, 1);
});

// ───────────────────────────── Determinism & Replay ─────────────────────────────

test('combo state is JSON-serialisable and R.replay() reproduces exact battle results deterministically', () => {
  const init = { seed: 'combo-replay-1', doctrine: 'architect', assurance: 1 };
  const log = [];
  let run = R.newRun(baseContent, init);

  const act = (a) => {
    log.push(a);
    const res = R.tryRunAction(baseContent, run, a);
    assert.ok(res.ok, res.error);
    run = res.run;
    return res.events;
  };

  // Pick first node and start battle
  const firstNode = run.map[0][0];
  act({ type: 'CHOOSE', index: 0 });
  act({ type: 'START_BATTLE' });

  // Play cards if possible, exercising detect -> respond or controls across rounds
  for (let round = 0; round < 3 && run.phase === 'battle' && !run.battle.over; round++) {
    // Play a detect card first if in hand and affordable, then respond if affordable
    for (const iid of [...run.battle.hand]) {
      const cur = run.battle;
      if (cur.over || !cur.hand.includes(iid)) continue;
      const d = B.effCard(baseContent, cur, iid);
      if (d.fn === 'detect' && B.cardCost(baseContent, cur, iid) <= cur.energy.cur) {
        const tgts = B.validTargets(baseContent, cur, iid);
        if (tgts.length) act({ type: 'BATTLE', action: { type: 'PLAY', iid, target: tgts[0] } });
      }
    }
    for (const iid of [...run.battle.hand]) {
      const cur = run.battle;
      if (cur.over || !cur.hand.includes(iid)) continue;
      const d = B.effCard(baseContent, cur, iid);
      if (B.cardCost(baseContent, cur, iid) <= cur.energy.cur && !d.unplayable && d.type !== 'status') {
        const tgts = B.validTargets(baseContent, cur, iid);
        if (tgts.length) act({ type: 'BATTLE', action: { type: 'PLAY', iid, target: tgts[0] } });
      }
    }
    // Check JSON round-trip of battle state
    const cloned = JSON.parse(JSON.stringify(run.battle));
    assert.equal(typeof cloned.soarCascade, 'boolean');
    assert.equal(typeof cloned.immutableUsed, 'boolean');
    assert.equal(typeof cloned.triadUsed, 'object');

    if (run.phase === 'battle' && !run.battle.over) {
      act({ type: 'BATTLE', action: { type: 'END_TURN' } });
    }
  }

  const rp = R.replay(baseContent, init, log);
  assert.ok(rp.ok, rp.error);
  assert.equal(JSON.stringify(rp.run.battle), JSON.stringify(run.battle));
});
