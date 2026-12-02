import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadContent } from '../scripts/lib/load.mjs';
import { starterDeck } from '../scripts/lib/bot.mjs';
import * as B from '../engine/battle.js';
import * as R from '../engine/run.js';
import * as A from '../engine/achievements.js';

const content = loadContent('enterprise', [], { allAdversaries: true });
const doctrine = content.doctrines.architect;

test('tuning defines 11 cumulative Threat Landscape rungs (0..10)', () => {
  const arr = content.tuning.assurance;
  assert.equal(arr.length, 11);
  for (let i = 0; i <= 10; i++) {
    assert.equal(arr[i].id, i);
    assert.ok(arr[i].name && arr[i].note);
  }
  assert.equal(arr[0].advPower, -1);
  assert.equal(arr[0].advEnergy, -1);
  assert.equal(arr[0].resilienceBonus, 10);

  assert.equal(arr[1].advPower, 0);
  assert.equal(arr[1].advEnergy, 0);
  assert.equal(arr[1].resilienceBonus, 0);

  // Cumulative rule fields from Rung 2 upward
  assert.equal(arr[2].startDebt, 1);
  assert.equal(arr[3].eliteStartFoothold, 1);
  assert.equal(arr[4].shopCostMult, 1.15);
  assert.equal(arr[5].stealthAct2, 1);
  assert.equal(arr[6].resilienceBonus, -6);
  assert.equal(arr[7].disabledSlot, 1);
  assert.equal(arr[8].round1HandPenalty, 1);
  assert.equal(arr[9].bossGoalNeedDelta, -1);
  assert.equal(arr[10].sigPowerBonus, 1);

  // Rung 10 carries all cumulative modifiers from Rung 2..10
  for (const k of ['startDebt', 'eliteStartFoothold', 'shopCostMult', 'stealthAct2', 'resilienceBonus', 'disabledSlot', 'round1HandPenalty', 'bossGoalNeedDelta', 'sigPowerBonus']) {
    assert.equal(arr[10][k], arr[10][k], `rung 10 has ${k}`);
    assert.ok(arr[10][k] !== undefined && arr[10][k] !== 0);
  }
});

test('Rung 2+ startDebt adds Technical Debt card when present and Rung 6+ applies resilienceBonus', () => {
  const r0 = R.newRun(content, { seed: 'rung-0', doctrine: 'architect', assurance: 0 });
  const r1 = R.newRun(content, { seed: 'rung-1', doctrine: 'architect', assurance: 1 });
  const r2 = R.newRun(content, { seed: 'rung-2', doctrine: 'architect', assurance: 2 });
  const r6 = R.newRun(content, { seed: 'rung-6', doctrine: 'architect', assurance: 6 });

  const debtCount = (run) => run.deck.filter(c => c.id === 'status.techdebt' || c.id === 's.debt').length;
  assert.equal(debtCount(r1), 0);
  assert.equal(r2.deck.length, r1.deck.length + 1);
  assert.equal(debtCount(r2), 1);

  assert.equal(r0.res.max, r1.res.max + 10);
  assert.equal(r6.res.max, r1.res.max - 6);
  assert.equal(r6.res.cur, r6.res.max);

  // Supports s.debt if a custom content pack defines s.debt instead of status.techdebt
  const custom = structuredClone(content);
  delete custom.cards['status.techdebt'];
  custom.cards['s.debt'] = { id: 's.debt', type: 'status', fn: 'govern', prop: 'tampering', cost: 0, rarity: 'status', unplayable: true, name: 'Technical Debt', desc: 'Unplayable.' };
  const rc = R.newRun(custom, { seed: 'rung-custom', doctrine: 'architect', assurance: 2 });
  assert.equal(rc.deck.filter(c => c.id === 's.debt').length, 1);
});

test('Rung 3+ eliteStartFoothold adds 1 hidden foothold only for elites and bosses', () => {
  const opts = (assurance, extraAdv) => ({
    seed: 'elite-foot',
    deck: starterDeck(content, 'architect'),
    adversary: { id: 'G0092', tier: 2, ...extraAdv },
    resilience: { cur: 50, max: 50 },
    relics: [],
    doctrine: 'architect',
    assurance
  });

  const normal1 = B.newBattle(content, opts(1, { boss: false, elite: false }));
  const normal3 = B.newBattle(content, opts(3, { boss: false, elite: false }));
  const elite1 = B.newBattle(content, opts(1, { boss: false, elite: true }));
  const elite3 = B.newBattle(content, opts(3, { boss: false, elite: true }));
  const boss1 = B.newBattle(content, opts(1, { boss: true, elite: false }));
  const boss3 = B.newBattle(content, opts(3, { boss: true, elite: false }));

  assert.equal(normal3.footholds.length, normal1.footholds.length);
  assert.equal(elite3.footholds.length, elite1.footholds.length + 1);
  assert.equal(boss3.footholds.length, boss1.footholds.length + 1);
  assert.ok(elite3.footholds.every(f => !f.revealed));
});

test('Rung 4+ shopCostMult scales card, relic, remove, and heal costs by 1.15 rounded', () => {
  const findShopStep = (assurance) => {
    const run = R.newRun(content, { seed: 'shop-rung-test', doctrine: 'architect', assurance });
    // Advance step 0 -> step 1 where shop may appear, or enter shop directly on step 1
    let cur = R.runAction(content, run, { type: 'CHOOSE', index: 0 }).run;
    cur = R.runAction(content, cur, { type: 'START_BATTLE' }).run;
    cur.battle = { ...cur.battle, over: true, result: { won: true, how: 'evicted', rounds: 2, resLost: 0, exposure: 10, evictions: 1, adversary: cur.node.adv, tier: 1, boss: false, harvested: 0, debt: 0, assetsDown: 0, resEnd: cur.res.cur, moneyDelta: 0, blocked: 0, cardsPlayed: 1, ttxScore: 0, jewelSafe: true, noReveal: false, spent: [] } };
    // Force shop node in step 1 to compare exact makeShop output
    cur.phase = 'map';
    cur.step = 1;
    cur.map[0][1] = [{ type: 'shop' }];
    cur.money = 500;
    cur.res.cur = 20;
    return R.runAction(content, cur, { type: 'CHOOSE', index: 0 }).run;
  };

  const s1 = findShopStep(1);
  const s4 = findShopStep(4);
  const mult = content.tuning.assurance[4].shopCostMult;
  assert.equal(mult, 1.15);
  assert.equal(s4.shop.removeCost, Math.round(content.tuning.shop.removeCost * mult));
  assert.equal(s4.shop.healCost, Math.round(content.tuning.shop.healCost * mult));
  assert.ok(s4.shop.slots.length === s1.shop.slots.length);
  for (let i = 0; i < s1.shop.slots.length; i++) {
    assert.ok(s4.shop.slots[i].cost >= s1.shop.slots[i].cost);
  }
  const afterHeal = R.runAction(content, s4, { type: 'HEAL_SHOP' }).run;
  assert.equal(afterHeal.money, 500 - s4.shop.healCost);
});

test('Rung 5+ stealthAct2 raises foothold stealth by 1 in Act 2+ but not Act 1', () => {
  const custom = structuredClone(content);
  custom.cards['test.scan3'] = {
    id: 'test.scan3', fn: 'detect', prop: 'spoofing', type: 'action', cost: 0, target: 'none', rarity: 'common',
    name: 'Scan Str 3', desc: 'Reveal stealth <= 3.', fx: [{ op: 'reveal', n: 1, str: 3 }]
  };
  const deck = [{ iid: 'scan', id: 'test.scan3', ml: 1 }, ...starterDeck(content, 'architect')];

  const mk = (assurance, act) => {
    const b = B.newBattle(custom, {
      seed: 'stealth-act',
      deck,
      drawOrder: ['scan'],
      adversary: { id: 'G0092', tier: 1, elite: true },
      resilience: { cur: 50, max: 50 },
      relics: [],
      doctrine: 'architect',
      assurance,
      act
    });
    // Ensure a single hidden foothold with base stealth 3
    b.footholds = [{ id: 'f99', asset: b.assets[0].id, tech: 'T1078', name: 'Valid Accounts', tactic: 'initial-access', kind: 'breach', stride: 'S', stealth: 3, grip: 2, revealed: false, revealedRound: null, persistent: false, c2: false, privileged: false, born: 0, by: 'test', mit: [] }];
    return b;
  };

  const bAct1 = mk(5, 1);
  B.battleAction(custom, bAct1, { type: 'PLAY', iid: 'scan', target: {} });
  assert.equal(bAct1.footholds[0].revealed, true, 'Act 1 stealth remains 3 and is revealed by str 3');

  const bAct2 = mk(5, 2);
  B.battleAction(custom, bAct2, { type: 'PLAY', iid: 'scan', target: {} });
  assert.equal(bAct2.footholds[0].revealed, false, 'Act 2 effective stealth is 4 so str 3 cannot reveal it');

  // Verify startBattle propagates run.act into battle.act
  const run = R.newRun(content, { seed: 'act-prop', doctrine: 'architect', assurance: 5 });
  run.act = 2;
  let br = R.runAction(content, run, { type: 'CHOOSE', index: 0 }).run;
  br = R.runAction(content, br, { type: 'START_BATTLE' }).run;
  assert.equal(br.battle.act, 2);
});

test('Rung 7+ disabledSlot deterministically reduces 1 non-jewel asset slot by 1', () => {
  const mk = (assurance, seed = 'slot-seed') => B.newBattle(content, {
    seed,
    deck: starterDeck(content, 'architect'),
    adversary: { id: 'G0092', tier: 1 },
    resilience: { cur: 50, max: 50 },
    relics: [],
    doctrine: 'architect',
    assurance
  });

  const b1 = mk(1);
  const b7a = mk(7, 'slot-seed');
  const b7b = mk(7, 'slot-seed');
  const baseSlots = content.tuning.battle.assetSlots;
  assert.ok(b1.assets.every(a => a.slots === baseSlots));

  const reduced = b7a.assets.filter(a => a.slots === baseSlots - 1);
  assert.equal(reduced.length, 1);
  assert.equal(reduced[0].jewel, false);
  assert.deepEqual(b7a.assets.map(a => a.slots), b7b.assets.map(a => a.slots));
});

test('Rung 8+ round1HandPenalty reduces Round 1 hand size by 1 only on Round 1', () => {
  const b = B.newBattle(content, {
    seed: 'hand-r8',
    deck: starterDeck(content, 'architect'),
    adversary: { id: 'G0092', tier: 1 },
    resilience: { cur: 50, max: 50 },
    relics: [],
    doctrine: 'architect',
    assurance: 8
  });
  const baseHand = content.tuning.battle.handSize;
  assert.equal(b.round, 1);
  assert.equal(b.hand.length, baseHand - 1);

  B.battleAction(content, b, { type: 'END_TURN' });
  if (!b.over) {
    assert.equal(b.round, 2);
    assert.equal(b.hand.length, baseHand);
  }
});

test('Rung 9+ bossGoalNeedDelta lowers boss goal need by 1 without affecting non-bosses', () => {
  const mk = (assurance, boss) => B.newBattle(content, {
    seed: 'boss-goal',
    deck: starterDeck(content, 'architect'),
    adversary: { id: 'G0092', tier: 3, boss },
    resilience: { cur: 50, max: 50 },
    relics: [],
    doctrine: 'architect',
    assurance
  });

  const n1 = mk(1, false);
  const n9 = mk(9, false);
  const b1 = mk(1, true);
  const b9 = mk(9, true);

  assert.equal(n9.goal.need, n1.goal.need);
  assert.equal(b9.goal.need, b1.goal.need - 1);
});

test('Rung 10 sigPowerBonus adds +1 power only to signature/assessed cards, not baseline filler', () => {
  const mk = (assurance) => B.newBattle(content, {
    seed: 'sig-a',
    deck: starterDeck(content, 'architect'),
    adversary: { id: 'G0102', tier: 2 },
    resilience: { cur: 50, max: 50 },
    relics: [],
    doctrine: 'architect',
    assurance
  });

  const b9 = mk(9);
  const b10 = mk(10);
  const attackKinds = new Set(['breach', 'spread', 'strike', 'escalate', 'exfil', 'impair']);

  const cards9 = Object.values(b9.adv.cards);
  const cards10 = Object.values(b10.adv.cards);
  assert.equal(cards10.length, cards9.length);

  let checkedSig = 0;
  let checkedBaseline = 0;
  for (let i = 0; i < cards9.length; i++) {
    const c9 = cards9[i], c10 = cards10[i];
    assert.equal(c10.id, c9.id);
    if (!attackKinds.has(c9.kind) || c9.power <= 0) continue;
    if (c9.baseline || c9.goalCard) {
      assert.equal(c10.power, c9.power, `filler card ${c9.id} must not gain sigPowerBonus`);
      checkedBaseline++;
    } else {
      assert.equal(c10.power, c9.power + 1, `signature/assessed card ${c9.id} must gain +1 power`);
      checkedSig++;
    }
  }
  assert.ok(checkedSig > 0, 'verified at least one signature/assessed attack card');
  assert.ok(checkedBaseline > 0, 'verified at least one baseline/goal attack card');
});

test('Rung 10 survives full R.replay() deterministically', () => {
  const init = { seed: 'rung10-replay', doctrine: 'architect', assurance: 10, mode: 'run', ttxId: null };
  let run = R.newRun(content, init);
  const log = [];
  const step = (a) => {
    const res = R.tryRunAction(content, run, a);
    assert.equal(res.ok, true, res.error);
    log.push(a);
    run = res.run;
  };
  step({ type: 'CHOOSE', index: 0 });
  step({ type: 'START_BATTLE' });
  if (run.battle.hand.length) {
    const iid = run.battle.hand.find(id => {
      const c = B.effCard(content, run.battle, id);
      return !c.unplayable && c.type !== 'status' && B.cardCost(content, run.battle, id) <= run.battle.energy.cur;
    });
    if (iid) {
      const tgt = B.validTargets(content, run.battle, iid)[0] || {};
      step({ type: 'BATTLE', action: { type: 'PLAY', iid, target: tgt } });
    }
  }
  step({ type: 'BATTLE', action: { type: 'END_TURN' } });
  step({ type: 'BATTLE', action: { type: 'FORFEIT' } });

  const rp = R.replay(content, init, log);
  assert.equal(rp.ok, true, rp.error);
  assert.deepEqual(rp.run.result, run.result);
  assert.equal(rp.run.deck.length, run.deck.length);
});

test('achievements unlock Rung N+1 up to cap 10 and preserve existing ach.* checks', () => {
  let profile = A.emptyProfile();
  assert.equal(profile.unlocks.assurance, 1);

  for (let rung = 1; rung <= 10; rung++) {
    const out = A.evaluate(content, profile, { progress: {} }, [
      { t: 'run_won', assurance: rung, doctrine: 'architect', points: 1000, relicCount: 1, money: 50, deck: { size: 12, maxDup: 1, techdebt: 0, ml3: 0, topFnShare: 0.5, fns: 3 } }
    ]);
    profile = out.profile;
    assert.equal(profile.unlocks.assurance, Math.min(10, rung + 1));
  }
  assert.equal(profile.unlocks.assurance, 10);
  assert.ok(profile.ach.unlocked['ach.win-ml2']);
  assert.ok(profile.ach.unlocked['ach.win-ml3']);
});
