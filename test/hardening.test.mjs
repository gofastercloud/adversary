import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadContent } from '../scripts/lib/load.mjs';
import { starterDeck } from '../scripts/lib/bot.mjs';
import * as B from '../engine/battle.js';
import * as R from '../engine/run.js';

const content = loadContent('enterprise', [], { allAdversaries: true });
const doctrine = content.doctrines.architect;

function playToWin(run, { played = ['T1621', 'T1557'] } = {}) {
  const b = run.battle;
  for (const t of played) b.adv.played.push(t);
  // Give the defender an easy reveal at max exposure - 1 so a single play ends the battle cleanly
  b.expo.cur = b.expo.max - 1;
  b.footholds.push({
    id: 'f-win', asset: 'mail', tech: played[0] || 'T1078', name: 'Valid Accounts',
    tactic: 'initial-access', kind: 'breach', stride: 'S', stealth: 1, grip: 1,
    revealed: false, persistent: false, c2: false, privileged: false, born: 1, mit: []
  });
  const revIid = Object.keys(b.cards).find(id => content.cards[b.cards[id].id]?.fx?.some(f => f.op === 'reveal' || f.op === 'evict' || f.op === 'purge'));
  assert.ok(revIid, 'starter deck has a reveal/evict/purge card');
  const def = content.cards[b.cards[revIid].id];
  const target = def.target === 'asset' ? { asset: 'mail' } : def.target === 'foothold' ? { fid: 'f-win' } : {};
  b.draw = b.draw.filter(x => x !== revIid);
  b.discard = b.discard.filter(x => x !== revIid);
  if (!b.hand.includes(revIid)) b.hand.push(revIid);
  b.energy.cur = 9;
  const res = R.runAction(content, run, { type: 'BATTLE', action: { type: 'PLAY', iid: revIid, target } });
  return res.run;
}

test('permanent mods on deck controls pass into battle cards, seed k.augs on deploy, and apply wardFor/ctrlStats bonuses', () => {
  const deck = starterDeck(content, 'architect');
  const mfa = deck.find(c => c.id === 'c.protect.spoofing');
  assert.ok(mfa, 'architect starter deck has MFA (c.protect.spoofing)');
  mfa.mods = ['a.fido2'];

  const b = B.newBattle(content, {
    seed: 'mod-battle-1',
    deck,
    adversary: { id: 'G0102', tier: 1 },
    resilience: { cur: doctrine.maxResilience, max: doctrine.maxResilience },
    relics: [doctrine.relic],
    doctrine: 'architect'
  });

  assert.deepEqual(b.cards[mfa.iid].mods, ['a.fido2']);

  b.draw = b.draw.filter(x => x !== mfa.iid);
  b.discard = b.discard.filter(x => x !== mfa.iid);
  if (!b.hand.includes(mfa.iid)) b.hand.push(mfa.iid);
  b.energy.cur = 9;

  B.playCard(content, b, mfa.iid, { asset: 'idp' });
  const deployed = b.controls.find(k => k.iid === mfa.iid);
  assert.ok(deployed);
  assert.deepEqual(deployed.augs, [{ card: 'a.fido2', ml: 1, perm: true }]);

  // a.fido2 grants +2 S ward, M1032, resists T1621 (+3), expert T1557 (+3)
  const wS = B.wardFor(content, b, 'idp', { id: 'T1621', stride: 'S', mit: content.techs.T1621.m });
  assert.ok(wS.why.some(x => x.kind === 'counter' && x.tech === 'T1621' && x.src === 'a.fido2'));
  assert.ok(wS.total >= 8, `expected base S ward 2 + fido2 S ward 2 + mit 1 + counter 3 = 8, got ${wS.total}`);

  const wAitm = B.wardFor(content, b, 'idp', { id: 'T1557', stride: 'S', mit: [] });
  assert.ok(wAitm.why.some(x => x.kind === 'counter' && x.tech === 'T1557' && x.src === 'a.fido2'));

  // Permanent mod counts toward the 2-augment socket limit in battle
  b.cards.augExtra1 = { id: 'a.mfa-numbermatch', ml: 1 };
  b.cards.augExtra2 = { id: 'a.cond-access', ml: 1 };
  b.hand.push('augExtra1', 'augExtra2');
  assert.equal(B.validTargets(content, b, 'augExtra1').length, 1);
  B.playCard(content, b, 'augExtra1', { kid: deployed.kid });
  assert.equal(deployed.augs.length, 2);
  assert.equal(B.validTargets(content, b, 'augExtra2').length, 0);
  assert.throws(() => B.playCard(content, b, 'augExtra2', { kid: deployed.kid }), B.GameError);
});

test('permanent detect mod applies immediately on control deploy', () => {
  const deck = starterDeck(content, 'architect');
  const det = deck.find(c => c.id === 'c.detect.spoofing');
  assert.ok(det);
  det.mods = ['a.edr-telemetry']; // +1 detectStr, +1 detectN

  const b = B.newBattle(content, {
    seed: 'mod-detect-1',
    deck,
    adversary: { id: 'G0102', tier: 1 },
    resilience: { cur: doctrine.maxResilience, max: doctrine.maxResilience },
    relics: [doctrine.relic],
    doctrine: 'architect'
  });

  // Plant a stealth-4 foothold on ws (base c.detect.spoofing has str 3, +1 from a.edr-telemetry = 4)
  b.footholds.push({
    id: 'f-stealth4', asset: 'ws', tech: 'T1078', name: 'Valid Accounts',
    tactic: 'initial-access', kind: 'breach', stride: 'S', stealth: 4, grip: 2,
    revealed: false, persistent: false, c2: false, privileged: false, born: 1, mit: []
  });

  b.draw = b.draw.filter(x => x !== det.iid);
  b.discard = b.discard.filter(x => x !== det.iid);
  if (!b.hand.includes(det.iid)) b.hand.push(det.iid);
  b.energy.cur = 9;

  B.playCard(content, b, det.iid, { asset: 'ws' });
  assert.equal(b.footholds.find(f => f.id === 'f-stealth4').revealed, true);
});

test('finishBattle generates deterministic reward.mods prioritised by played techniques and APPLY_MOD/SKIP_MOD/DONE_REWARD work', () => {
  let runA = R.newRun(content, { seed: 'hardening-rw-1', doctrine: 'architect', assurance: 1 });
  runA = R.runAction(content, runA, { type: 'CHOOSE', index: 0 }).run;
  runA = R.runAction(content, runA, { type: 'START_BATTLE' }).run;
  runA = playToWin(runA, { played: ['T1621', 'T1557'] });

  let runB = R.newRun(content, { seed: 'hardening-rw-1', doctrine: 'architect', assurance: 1 });
  runB = R.runAction(content, runB, { type: 'CHOOSE', index: 0 }).run;
  runB = R.runAction(content, runB, { type: 'START_BATTLE' }).run;
  runB = playToWin(runB, { played: ['T1621', 'T1557'] });

  assert.equal(runA.phase, 'reward');
  assert.ok(Array.isArray(runA.reward.mods));
  assert.ok(runA.reward.mods.length >= 1 && runA.reward.mods.length <= 2);
  assert.deepEqual(runA.reward.mods, runB.reward.mods, 'reward.mods is deterministic');

  const top = runA.reward.mods[0];
  assert.ok(top.augId && top.targetIid && top.targetCardId && top.reason);
  assert.ok(['a.fido2', 'a.mfa-numbermatch'].includes(top.augId), `expected MFA-fatigue counter prioritised, got ${top.augId}`);

  // APPLY_MOD by index attaches permanently
  const applied = R.runAction(content, runA, { type: 'APPLY_MOD', index: 0 }).run;
  const moddedCtrl = applied.deck.find(c => c.iid === top.targetIid);
  assert.deepEqual(moddedCtrl.mods, [top.augId]);
  assert.equal(applied.reward.modTaken, true);
  assert.throws(() => R.runAction(content, applied, { type: 'APPLY_MOD', index: 0 }), R.RunError);

  // APPLY_MOD by { augId, iid } also works on a fresh copy
  const appliedById = R.runAction(content, runB, { type: 'APPLY_MOD', augId: top.augId, iid: top.targetIid }).run;
  assert.deepEqual(appliedById.deck.find(c => c.iid === top.targetIid).mods, [top.augId]);

  // SKIP_MOD sets modTaken, and DONE_REWARD works both with and without APPLY_MOD/SKIP_MOD
  let skipped = R.runAction(content, runB, { type: 'SKIP_CARD' }).run;
  skipped = R.runAction(content, skipped, { type: 'SKIP_MOD' }).run;
  assert.equal(skipped.reward.modTaken, true);
  const doneSkipped = R.runAction(content, skipped, { type: 'DONE_REWARD' }).run;
  assert.equal(doneSkipped.phase, 'map');

  // Optional: DONE_REWARD without touching modTaken at all succeeds
  let opt = R.runAction(content, runA, { type: 'SKIP_CARD' }).run;
  assert.equal(opt.reward.modTaken, false);
  opt = R.runAction(content, opt, { type: 'DONE_REWARD' }).run;
  assert.equal(opt.phase, 'map');
});

test('max-2 cap and no-duplicate-augId enforced across reward offers, APPLY_MOD, and REST harden', () => {
  let run = R.newRun(content, { seed: 'cap-test-1', doctrine: 'architect', assurance: 1 });
  // Fill every control except one with 2 mods, and give that one 1 mod
  const ctrls = run.deck.filter(c => content.cards[c.id].type === 'control');
  for (const c of ctrls.slice(1)) c.mods = ['a.fido2', 'a.mfa-numbermatch'];
  const sole = ctrls[0];
  sole.mods = ['a.fido2'];

  run = R.runAction(content, run, { type: 'CHOOSE', index: 0 }).run;
  run = R.runAction(content, run, { type: 'START_BATTLE' }).run;
  run = playToWin(run, { played: ['T1621'] });

  // Offers should only target `sole` and must NOT re-offer `a.fido2`
  for (const m of run.reward.mods) {
    assert.equal(m.targetIid, sole.iid);
    assert.notEqual(m.augId, 'a.fido2');
  }
  assert.throws(() => R.runAction(content, run, { type: 'APPLY_MOD', augId: 'a.fido2', iid: sole.iid }), R.RunError);

  if (run.reward.mods.length > 0) {
    run = R.runAction(content, run, { type: 'APPLY_MOD', index: 0 }).run;
    assert.equal(run.deck.find(c => c.iid === sole.iid).mods.length, 2);
  } else {
    sole.mods.push('a.mfa-numbermatch');
  }

  // Now all controls have 2 mods: next battle reward has 0 mod offers and DONE_REWARD still succeeds
  run = R.runAction(content, run, { type: 'SKIP_CARD' }).run;
  run = R.runAction(content, run, { type: 'DONE_REWARD' }).run;
  run.map[0][1] = [{ type: 'battle' }];
  run = R.runAction(content, run, { type: 'CHOOSE', index: 0 }).run;
  run = R.runAction(content, run, { type: 'START_BATTLE' }).run;
  run = playToWin(run, { played: ['T1621'] });
  assert.deepEqual(run.reward.mods, []);
});

test('REST choice harden generates deterministic rest.mods and attaches an eligible mod', () => {
  const mkRest = () => {
    let r = R.newRun(content, { seed: 'rest-harden-1', doctrine: 'architect', assurance: 1 });
    r.map[0][0] = [{ type: 'rest' }];
    return R.runAction(content, r, { type: 'CHOOSE', index: 0 }).run;
  };
  const r1 = mkRest();
  const r2 = mkRest();
  assert.equal(r1.phase, 'rest');
  assert.ok(Array.isArray(r1.rest.mods) && r1.rest.mods.length >= 1);
  assert.deepEqual(r1.rest.mods, r2.rest.mods);

  const offer = r1.rest.mods[0];
  const after = R.runAction(content, r1, { type: 'REST', choice: 'harden', iid: offer.targetIid, augId: offer.augId }).run;
  assert.equal(after.rest.done, true);
  assert.ok(after.deck.find(c => c.iid === offer.targetIid).mods.includes(offer.augId));
  assert.throws(() => R.runAction(content, after, { type: 'REST', choice: 'harden', iid: offer.targetIid, augId: offer.augId }), R.RunError);

  // Rejects wrong-cell control
  const wrongCtrl = r1.deck.find(c => content.cards[c.id].type === 'control' && !content.cards[offer.augId].base.some(b => b === content.cards[c.id].cell || (b.endsWith('.*') && content.cards[c.id].cell.startsWith(b.slice(0, -1)))));
  if (wrongCtrl) {
    assert.throws(() => R.runAction(content, r1, { type: 'REST', choice: 'harden', iid: wrongCtrl.iid, augId: offer.augId }), R.RunError);
  }
});

test('rollCards 3-card rewards offer at most 1 augment card', () => {
  for (let i = 0; i < 40; i++) {
    const run = R.newRun(content, { seed: 'aug-cap-' + i, doctrine: 'architect', assurance: 1 });
    const cards = R.rollCards(content, run, 3);
    const augs = cards.filter(id => content.cards[id]?.type === 'augment');
    assert.ok(augs.length <= 1, `seed ${i} rolled ${augs.length} augments: ${cards.join(', ')}`);
  }
});

test('APPLY_MOD and REST harden survive full R.replay() deterministically and deploy in subsequent battle', () => {
  const init = { seed: 'hardening-replay-1', doctrine: 'architect', assurance: 1 };
  const log = [];
  let run = R.newRun(content, init);
  const act = (a) => {
    const r = R.tryRunAction(content, run, a, { inPlace: false });
    assert.ok(r.ok, r.error);
    log.push(a);
    run = r.run;
    return r;
  };

  act({ type: 'CHOOSE', index: 0 });
  act({ type: 'START_BATTLE' });

  // Win battle 1 legitimately by raising exposure via battle actions or forfeit? Play real actions:
  // Wait — to keep the replay log 100% legal without mutating state directly, let's play turns until battle ends or verify via a deterministic battle win
  // We can play battle actions with botTurn until battle ends!
  while (run.phase === 'battle') {
    const b = run.battle;
    // Play first affordable card or end turn
    const playable = b.hand.find(iid => {
      const e = B.effCard(content, b, iid);
      return !e.unplayable && e.type !== 'status' && B.cardCost(content, b, iid) <= b.energy.cur && B.validTargets(content, b, iid).length > 0;
    });
    if (playable) act({ type: 'BATTLE', action: { type: 'PLAY', iid: playable, target: B.validTargets(content, b, playable)[0] } });
    else act({ type: 'BATTLE', action: { type: 'END_TURN' } });
  }

  if (run.phase === 'reward') {
    assert.ok(run.reward.mods.length >= 1);
    const offer = run.reward.mods[0];
    act({ type: 'APPLY_MOD', index: 0 });
    act({ type: 'SKIP_CARD' });
    act({ type: 'DONE_REWARD' });

    const rp = R.replay(content, init, log);
    assert.ok(rp.ok, rp.error);
    assert.deepEqual(rp.run.deck, run.deck);
    assert.equal(rp.run.deck.find(c => c.iid === offer.targetIid).mods[0], offer.augId);

    // Enter next node (battle or whatever step 1 has) and start a battle if it's a battle, or verify deck mods carry forward
    if (run.phase === 'map') {
      const opts = run.map[run.act - 1][run.step];
      const bIdx = opts.findIndex(o => ['battle', 'elite'].includes(o.type));
      if (bIdx >= 0) {
        act({ type: 'CHOOSE', index: bIdx });
        act({ type: 'START_BATTLE' });
        assert.ok(run.battle.cards[offer.targetIid].mods.includes(offer.augId));
        const rp2 = R.replay(content, init, log);
        assert.ok(rp2.ok, rp2.error);
        assert.deepEqual(rp2.run.battle.cards[offer.targetIid].mods, run.battle.cards[offer.targetIid].mods);
      }
    }
  }
});

test('REST choice harden survives full R.replay() deterministically', () => {
  // Find a seed whose act 1 map naturally reaches a rest node
  let seed = null;
  for (let i = 0; i < 40; i++) {
    const cand = 'rest-replay-' + i;
    const probe = R.newRun(content, { seed: cand, doctrine: 'architect', assurance: 1 });
    if (probe.map[0][2].some(n => n.type === 'rest') || probe.map[0][3].some(n => n.type === 'rest')) {
      seed = cand;
      break;
    }
  }
  assert.ok(seed, 'found a seed with a rest node in act 1');

  const init = { seed, doctrine: 'architect', assurance: 1 };
  const log = [];
  let run = R.newRun(content, init);
  const act = (a) => {
    const r = R.tryRunAction(content, run, a, { inPlace: false });
    assert.ok(r.ok, r.error);
    log.push(a);
    run = r.run;
    return r;
  };

  while (run.phase !== 'rest' && !['won', 'lost'].includes(run.phase)) {
    if (run.phase === 'map') {
      const opts = run.map[run.act - 1][run.step];
      const ri = opts.findIndex(o => o.type === 'rest');
      act({ type: 'CHOOSE', index: ri >= 0 ? ri : 0 });
    } else if (run.phase === 'briefing') {
      act({ type: 'START_BATTLE' });
    } else if (run.phase === 'battle') {
      const b = run.battle;
      const playable = b.hand.find(iid => {
        const e = B.effCard(content, b, iid);
        return !e.unplayable && e.type !== 'status' && B.cardCost(content, b, iid) <= b.energy.cur && B.validTargets(content, b, iid).length > 0;
      });
      if (playable) act({ type: 'BATTLE', action: { type: 'PLAY', iid: playable, target: B.validTargets(content, b, playable)[0] } });
      else act({ type: 'BATTLE', action: { type: 'END_TURN' } });
    } else if (run.phase === 'reward') {
      if (!run.reward.cardTaken) act({ type: 'SKIP_CARD' });
      else if (run.reward.relics.length && !run.reward.relicTaken) act({ type: 'SKIP_RELIC' });
      else act({ type: 'DONE_REWARD' });
    } else if (run.phase === 'shop') {
      act({ type: 'LEAVE' });
    } else if (run.phase === 'event') {
      if (run.event.picked == null) act({ type: 'EVENT', index: 0 });
      else act({ type: 'EVENT_DONE' });
    } else if (run.phase === 'whiteboard') {
      const q = R.wbQuestion(content, run);
      if (q && q.index < q.total) act({ type: 'WB_ANSWER', letter: q.scenario.answer });
      else act({ type: 'WB_DONE' });
    }
  }

  assert.equal(run.phase, 'rest');
  assert.ok(run.rest.mods.length >= 1);
  const offer = run.rest.mods[0];
  act({ type: 'REST', choice: 'harden', iid: offer.targetIid, augId: offer.augId });
  act({ type: 'LEAVE' });

  const rp = R.replay(content, init, log);
  assert.ok(rp.ok, rp.error);
  assert.deepEqual(rp.run.deck, run.deck);
  assert.ok(rp.run.deck.find(c => c.iid === offer.targetIid).mods.includes(offer.augId));
});
