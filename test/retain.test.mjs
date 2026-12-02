import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadContent } from '../scripts/lib/load.mjs';
import { starterDeck } from '../scripts/lib/bot.mjs';
import * as B from '../engine/battle.js';
import * as R from '../engine/run.js';

const content = loadContent('enterprise', [], { allAdversaries: true });
const doctrine = content.doctrines.architect;

function makeBattle(extraDeck = [], seed = 'retain-unit') {
  const deck = [...starterDeck(content, 'architect'), ...extraDeck];
  return B.newBattle(content, {
    seed,
    deck,
    adversary: { id: 'G0102', tier: 1 },
    resilience: { cur: doctrine.maxResilience, max: doctrine.maxResilience },
    relics: [doctrine.relic],
    doctrine: 'architect'
  });
}

test('newBattle initialises retainIid to null', () => {
  const b = makeBattle();
  assert.equal(b.retainIid, null);
});

test('RETAIN pins, toggles off, switches, and clears with null while emitting retain events', () => {
  const b = makeBattle();
  const [first, second] = b.hand;
  assert.ok(first && second && first !== second);

  const ev1 = B.battleAction(content, b, { type: 'RETAIN', iid: first });
  assert.equal(b.retainIid, first);
  assert.deepEqual(ev1, [{ t: 'retain', iid: first }]);

  // Calling RETAIN on the already-pinned iid unpins it
  const ev2 = B.battleAction(content, b, { type: 'RETAIN', iid: first });
  assert.equal(b.retainIid, null);
  assert.deepEqual(ev2, [{ t: 'retain', iid: null }]);

  // Pinning again, then switching to a different card in hand
  B.battleAction(content, b, { type: 'RETAIN', iid: first });
  const ev3 = B.battleAction(content, b, { type: 'RETAIN', iid: second });
  assert.equal(b.retainIid, second);
  assert.deepEqual(ev3, [{ t: 'retain', iid: second }]);

  // Clearing explicitly with iid: null
  const ev4 = B.battleAction(content, b, { type: 'RETAIN', iid: null });
  assert.equal(b.retainIid, null);
  assert.deepEqual(ev4, [{ t: 'retain', iid: null }]);
});

test('RETAIN rejects cards not in hand, unplayable status cards, and non-defender states', () => {
  const b = makeBattle([{ iid: 'debt-1', id: 'status.techdebt', ml: 1 }]);
  // Put the status card directly into hand to test rejection deterministically
  b.draw = b.draw.filter(id => id !== 'debt-1');
  b.discard = b.discard.filter(id => id !== 'debt-1');
  if (!b.hand.includes('debt-1')) b.hand.push('debt-1');

  assert.throws(() => B.battleAction(content, b, { type: 'RETAIN', iid: 'missing-iid' }), B.GameError);
  assert.throws(() => B.battleAction(content, b, { type: 'RETAIN', iid: 'debt-1' }), B.GameError);
  assert.equal(b.retainIid, null);

  // Over / non-defender battle state rejects RETAIN
  b.phase = 'adversary';
  assert.throws(() => B.battleAction(content, b, { type: 'RETAIN', iid: b.hand[0] }), B.GameError);
  b.phase = 'defender';
  b.over = true;
  assert.throws(() => B.battleAction(content, b, { type: 'RETAIN', iid: b.hand[0] }), B.GameError);
});

test('playing the retained card clears retainIid', () => {
  const b = makeBattle();
  const playable = b.hand.find(iid => {
    const c = B.effCard(content, b, iid);
    return !c.unplayable && c.type !== 'status' && B.cardCost(content, b, iid) <= b.energy.cur && B.validTargets(content, b, iid).length > 0;
  });
  assert.ok(playable);
  B.battleAction(content, b, { type: 'RETAIN', iid: playable });
  assert.equal(b.retainIid, playable);

  const target = B.validTargets(content, b, playable)[0];
  B.battleAction(content, b, { type: 'PLAY', iid: playable, target });
  assert.equal(b.retainIid, null);
});

test('endTurn preserves retained card into next round and startRound draws handSize - 1 fresh cards', () => {
  const b = makeBattle([], 'retain-turn');
  const handSize = b.hand.length;
  const kept = b.hand[0];
  const others = b.hand.slice(1);

  B.battleAction(content, b, { type: 'RETAIN', iid: kept });
  assert.equal(b.retainIid, kept);

  B.battleAction(content, b, { type: 'END_TURN' });
  assert.equal(b.over, false);
  assert.equal(b.round, 2);
  assert.equal(b.retainIid, null);
  assert.equal(b.hand.length, handSize);
  assert.equal(b.hand[0], kept);
  assert.ok(!b.discard.includes(kept), 'retained card must not be discarded');
  for (const oid of others) {
    assert.ok(!b.hand.includes(oid) || b.draw.length === 0, 'non-retained cards were discarded before drawing');
  }
});

test('unaffordable playable card can be retained across endTurn', () => {
  const b = makeBattle([], 'retain-unaffordable');
  b.energy.cur = 0;
  const costly = b.hand.find(iid => B.cardCost(content, b, iid) > 0);
  assert.ok(costly);
  B.battleAction(content, b, { type: 'RETAIN', iid: costly });
  assert.equal(b.retainIid, costly);

  B.battleAction(content, b, { type: 'END_TURN' });
  assert.equal(b.round, 2);
  assert.ok(b.hand.includes(costly));
});

test('RETAIN actions survive full R.replay() deterministically and remain optional for existing logs', () => {
  const init = { seed: 'retain-replay-1', doctrine: 'architect', assurance: 1 };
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
  const keepIid = run.battle.hand[0];
  act({ type: 'BATTLE', action: { type: 'RETAIN', iid: keepIid } });
  assert.equal(run.battle.retainIid, keepIid);
  act({ type: 'BATTLE', action: { type: 'END_TURN' } });
  assert.equal(run.battle.round, 2);
  assert.ok(run.battle.hand.includes(keepIid));
  assert.equal(run.battle.retainIid, null);

  const rp = R.replay(content, init, log);
  assert.ok(rp.ok, rp.error);
  assert.deepEqual(rp.run.battle.hand, run.battle.hand);
  assert.deepEqual(rp.run.battle.discard, run.battle.discard);
  assert.deepEqual(rp.run.battle.draw, run.battle.draw);
  assert.equal(rp.run.battle.retainIid, null);

  // Optional: a log without RETAIN replays cleanly as well
  const rpNoRetain = R.replay(content, init, [
    { type: 'CHOOSE', index: 0 },
    { type: 'START_BATTLE' },
    { type: 'BATTLE', action: { type: 'END_TURN' } }
  ]);
  assert.ok(rpNoRetain.ok, rpNoRetain.error);
  assert.equal(rpNoRetain.run.battle.retainIid, null);
});
