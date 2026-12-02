import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadContent } from '../scripts/lib/load.mjs';
import { starterDeck } from '../scripts/lib/bot.mjs';
import * as B from '../engine/battle.js';
import { intentWard, intentWardSummary, threatTrajectory } from '../web/js/intent-ward.js';

const content = loadContent('enterprise', [], { allAdversaries: true });
const doctrine = content.doctrines.architect;

function battleWithIntent(seedPrefix = 'iw') {
  for (let i = 1; i <= 60; i++) {
    const b = B.newBattle(content, { seed: `${seedPrefix}-${i}`, deck: starterDeck(content, 'architect'), adversary: { id: 'G1043', tier: 1 }, resilience: { cur: doctrine.maxResilience, max: doctrine.maxResilience }, relics: [doctrine.relic], doctrine: 'architect' });
    b.intel = 3;
    const I = B.intentView(content, b);
    if (I?.asset && ['breach', 'spread', 'strike', 'exfil', 'disable'].includes(I.kind)) return b;
  }
  throw new Error('no seed with a ward-tested intent');
}

test('no chip below intel level 3, or without a planned move', () => {
  const b = battleWithIntent();
  for (const lvl of [0, 1, 2]) {
    b.intel = lvl;
    assert.equal(intentWard(content, b, B.intentView(content, b)), null, `level ${lvl}`);
  }
  b.intel = 3;
  assert.equal(intentWard(content, b, null), null);
  b.adv.intent = null;
  assert.equal(intentWard(content, b, B.intentView(content, b)), null);
});

test('chip numbers are the engine wardFor() total and the panel power', () => {
  const b = battleWithIntent();
  b.intel = 3;
  const I = B.intentView(content, b);
  const card = b.adv.cards[b.adv.intent.uid];
  const w = B.wardFor(content, b, I.asset, card, { useCreds: card.kind === 'spread' }).total;
  const chip = intentWard(content, b, I);
  assert.ok(chip, 'chip expected at level 3');
  assert.equal(chip.asset, I.asset);
  assert.equal(chip.stride, I.stride);
  assert.equal(chip.ward, w);
  assert.equal(chip.power, I.power);
  assert.equal(chip.holds, w >= I.power);
  assert.equal(chip.long, `${I.stride} ward ${w} vs power ${I.power}`);
  assert.equal(chip.aria, `${chip.word} ward ${w} versus attack power ${I.power}: ${chip.holds ? 'holds' : 'breaks'}`);
  assert.match(chip.tip, /^.+ ward \d+ versus attack power \d+: (holds|breaks)\. /);
  assert.ok(chip.tip.endsWith(chip.holds ? 'already stops this attack.' : `Add ${chip.word} ward to this asset to block it.`));
});

test('holds when ward >= power, breaks when below; short form is ASCII', () => {
  const b = battleWithIntent();
  b.intel = 3;
  const I = B.intentView(content, b);
  const A = b.assets.find(a => a.id === I.asset);
  const card = b.adv.cards[b.adv.intent.uid];
  // baseWard is a real engine input to wardFor(); use it to put the ward exactly at, and then just below, the power
  A.baseWard = 0;
  const w0 = B.wardFor(content, b, A.id, card, { useCreds: card.kind === 'spread' }).total;
  A.baseWard = Math.max(0, I.power - w0);
  const atPower = intentWard(content, b, I);
  assert.equal(atPower.ward, Math.max(w0, I.power));
  assert.equal(atPower.holds, true);
  assert.equal(atPower.aria.endsWith(': holds'), true);
  assert.match(atPower.short, /^[A-Z] \d+>=\d+$/);
  if (I.power > 0) {
    A.baseWard = 0;
    const below = intentWard(content, b, I);
    assert.equal(below.holds, w0 >= I.power);
    assert.equal(below.aria.endsWith(below.holds ? ': holds' : ': breaks'), true);
    assert.match(below.short, /^[A-Z] \d+(<|>=)\d+$/);
  }
});

test('non-ward kinds never get a chip', () => {
  const b = battleWithIntent();
  b.intel = 3;
  const I = B.intentView(content, b);
  for (const kind of ['prep', 'arm', 'persist', 'evade', 'map', 'stage', 'beacon', 'creds']) {
    assert.equal(intentWard(content, b, { ...I, kind }), null, kind);
  }
});

test('intentWard includes diff and Ward X vs Power Y (diff) label', () => {
  const b = battleWithIntent();
  b.intel = 3;
  const I = B.intentView(content, b);
  const A = b.assets.find(a => a.id === I.asset);
  const card = b.adv.cards[b.adv.intent.uid];

  A.baseWard = 0;
  const w0 = B.wardFor(content, b, A.id, card, { useCreds: card.kind === 'spread' }).total;
  A.baseWard = Math.max(0, I.power - w0 + 2);
  const surplus = intentWard(content, b, I);
  assert.equal(surplus.diff, surplus.ward - surplus.power);
  assert.equal(surplus.diffText, `+${surplus.diff}`);
  assert.equal(surplus.wardDiff, `Ward ${surplus.ward} vs Power ${surplus.power} (${surplus.diffText})`);

  if (I.power > 0) {
    A.baseWard = 0;
    const deficit = intentWard(content, b, I);
    if (deficit.ward < deficit.power) {
      assert.equal(deficit.diff, deficit.ward - deficit.power);
      assert.equal(deficit.diffText, `${deficit.diff}`);
      assert.equal(deficit.wardDiff, `Ward ${deficit.ward} vs Power ${deficit.power} (${deficit.diff})`);
    }
  }
});

test('intentWardSummary and threatTrajectory work at intel >= 1 when target asset is known and highlight spread edge', () => {
  const b = battleWithIntent();
  const spreadCard = Object.values(b.adv.cards).find(c => c.kind === 'spread');
  assert.ok(spreadCard, 'expected a spread card in adversary deck');

  const srcAsset = b.assets[0];
  const dstId = srcAsset.adjacent[0];
  b.footholds = [{ id: 'f1', asset: srcAsset.id, tech: 'T1078', name: 'Valid Accounts', tactic: 'initial-access', kind: 'breach', stride: 'S', stealth: 3, grip: 2, revealed: false, revealedRound: null, persistent: false, c2: false, privileged: false, born: 1, by: 'test', mit: [] }];
  b.adv.intent = { uid: spreadCard.uid, asset: dstId, fid: 'f1' };

  // Below intel 1: hidden
  b.intel = 0;
  assert.equal(intentWardSummary(content, b, B.intentView(content, b)), null);
  assert.equal(threatTrajectory(content, b, B.intentView(content, b)), null);

  // Intel 2: target asset & spread source are visible via intentView, ward chip waits for power
  b.intel = 2;
  const iv2 = B.intentView(content, b);
  assert.equal(iv2.asset, dstId);
  assert.equal(iv2.from, srcAsset.id);
  const sum2 = intentWardSummary(content, b, iv2);
  assert.ok(sum2);
  assert.equal(sum2.asset, dstId);
  assert.equal(sum2.from, srcAsset.id);
  assert.equal(sum2.edgeKey, [srcAsset.id, dstId].sort().join('|'));
  assert.equal(sum2.ward, null);
  assert.deepEqual(threatTrajectory(content, b, iv2), {
    from: srcAsset.id,
    to: dstId,
    key: [srcAsset.id, dstId].sort().join('|'),
    kind: 'spread'
  });

  // Intel >= 1 with explicit target & power (synthetic view) resolves ward summary cleanly
  const sum1 = intentWardSummary(content, b, {
    level: 1,
    kind: 'spread',
    asset: dstId,
    from: srcAsset.id,
    stride: spreadCard.stride,
    power: spreadCard.power
  });
  assert.ok(sum1?.ward);
  assert.equal(sum1.ward.asset, dstId);
  assert.equal(sum1.ward.long, sum1.ward.wardDiff);
  assert.match(sum1.ward.long, /^Ward \d+ vs Power \d+ \(([+-]?\d+)\)$/);
  assert.equal(sum1.edgeKey, [srcAsset.id, dstId].sort().join('|'));

  // Intel 3 via intentView: both trajectory and ward chip are present
  b.intel = 3;
  const iv3 = B.intentView(content, b);
  const sum3 = intentWardSummary(content, b, iv3);
  assert.ok(sum3?.ward);
  assert.equal(sum3.edgeKey, [srcAsset.id, dstId].sort().join('|'));
  assert.equal(sum3.ward.long, sum3.ward.wardDiff);
  assert.match(sum3.ward.wardDiff, /^Ward \d+ vs Power \d+ \(([+-]?\d+)\)$/);

  // Non-spread intent has no lateral-movement edge
  const breachCard = Object.values(b.adv.cards).find(c => c.kind === 'breach');
  if (breachCard) {
    b.adv.intent = { uid: breachCard.uid, asset: dstId, fid: null };
    const ivBreach = B.intentView(content, b);
    const sumBreach = intentWardSummary(content, b, ivBreach);
    assert.ok(sumBreach);
    assert.equal(sumBreach.from, null);
    assert.equal(sumBreach.edgeKey, null);
  }
});
