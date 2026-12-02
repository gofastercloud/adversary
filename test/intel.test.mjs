import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadContent, listScenarios } from '../scripts/lib/load.mjs';
import * as R from '../engine/run.js';
import { actBossIntel, cardCountersBoss, nodeThreatPreview } from '../engine/intel.js';

const packs = listScenarios();

test('actBossIntel resolves boss metadata and top 3 counter-mitigations across all packs and acts', () => {
  assert.ok(packs.length >= 1, 'expected at least one scenario pack');
  for (const packId of packs) {
    const content = loadContent(packId);
    const acts = content.roster?.acts || [];
    assert.ok(acts.length > 0, `${packId} should have acts`);
    for (let act = 1; act <= acts.length; act++) {
      const intel = actBossIntel(content, act);
      assert.ok(intel, `${packId} act ${act} should produce boss intel`);
      assert.equal(intel.id, acts[act - 1].boss);
      assert.equal(typeof intel.name, 'string');
      assert.ok(intel.name.length > 0);
      assert.equal(typeof intel.icon, 'string');
      assert.equal(typeof intel.color, 'string');
      assert.equal(typeof intel.motive, 'string');
      assert.ok(intel.goal, `${packId} act ${act} boss should have a goal`);
      assert.ok(Array.isArray(intel.topMitigations));
      assert.ok(intel.topMitigations.length >= 1 && intel.topMitigations.length <= 3, `${packId} act ${act} should have 1..3 top mitigations`);
      for (let i = 0; i < intel.topMitigations.length; i++) {
        const m = intel.topMitigations[i];
        assert.match(m.id, /^M\d{4}$/);
        assert.ok(!['M1055', 'M1056', 'M0816'].includes(m.id), `non-actionable mitigation ${m.id} should be excluded`);
        assert.equal(typeof m.name, 'string');
        assert.ok(m.name.length > 0);
        assert.ok(Number.isInteger(m.count) && m.count > 0);
        if (i > 0) {
          const prev = intel.topMitigations[i - 1];
          assert.ok(
            prev.count > m.count || (prev.count === m.count && prev.id < m.id),
            'topMitigations must be sorted by count desc then id asc'
          );
        }
      }
    }
    assert.equal(actBossIntel(content, 0), null);
    assert.equal(actBossIntel(content, acts.length + 1), null);
  }
});

test('actBossIntel is pure, deterministic, and supports content.mitigations fallback', () => {
  const content = loadContent('enterprise');
  const before = JSON.stringify(content.roster);
  const a = actBossIntel(content, 3);
  const b = actBossIntel(content, 3);
  assert.deepEqual(a, b);
  assert.equal(JSON.stringify(content.roster), before);

  // Synthetic content using content.mitigations instead of content.mits
  const synthetic = {
    roster: { acts: [{ name: 'Act I', battle: ['G1'], elite: ['G1'], boss: 'G1', tiers: { battle: 1, elite: 2, boss: 3 } }] },
    adversaries: {
      G1: {
        id: 'G1',
        name: 'Test Boss',
        techs: [
          { id: 'T1078', n: 'Valid Accounts', tac: ['initial-access'], m: ['M1032', 'M1026'], ev: 3 },
          { id: 'T1133', n: 'External Remote', tac: ['initial-access'], m: ['M1032'], ev: 2 },
          { id: 'T1059', n: 'Command', tac: ['execution'], m: ['M1038', 'M1026'], ev: 2 }
        ]
      }
    },
    adversaryMeta: { G1: { name: 'Test Boss', goal: 'exfil', icon: 'skull', color: '#ff5470', motive: 'Test motive' } },
    mitigations: {
      M1032: { n: 'Multi-factor Authentication' },
      M1026: { n: 'Privileged Account Management' },
      M1038: { n: 'Execution Prevention' }
    },
    tuning: { goals: { exfil: { name: 'Steal data', icon: 'download', blurb: 'Exfiltrate data.' } } }
  };
  const s = actBossIntel(synthetic, 1);
  assert.equal(s.name, 'Test Boss');
  assert.deepEqual(s.topMitigations.map(m => [m.id, m.count]), [['M1026', 2], ['M1032', 2], ['M1038', 1]]);
  assert.equal(s.topMitigations[0].name, 'Privileged Account Management');
});

test('cardCountersBoss matches card.mit and card.aug.mit against boss topMitigations', () => {
  const content = loadContent('enterprise');
  const bossIntel = {
    id: 'G0016',
    topMitigations: [
      { id: 'M1032', name: 'Multi-factor Authentication', count: 6 },
      { id: 'M1026', name: 'Privileged Account Management', count: 5 },
      { id: 'M1029', name: 'Remote Data Storage', count: 3 }
    ]
  };
  // Control card with card.mit containing M1032
  const mfaMatches = cardCountersBoss(content, 'c.protect.spoofing', bossIntel);
  assert.deepEqual(mfaMatches, ['M1032']);

  // Control card with card.mit containing M1026
  const pamMatches = cardCountersBoss(content, 'c.protect.elevation', bossIntel);
  assert.deepEqual(pamMatches, ['M1026']);

  // Augment card with card.aug.mit containing M1029
  const wormMatches = cardCountersBoss(content, 'a.worm-logs', bossIntel);
  assert.deepEqual(wormMatches, ['M1029']);

  // Card without matching mitigations
  assert.deepEqual(cardCountersBoss(content, 'c.govern.spoofing', bossIntel), []);

  // Missing inputs
  assert.deepEqual(cardCountersBoss(content, 'nonexistent', bossIntel), []);
  assert.deepEqual(cardCountersBoss(content, 'c.protect.spoofing', null), []);
});

test('nodeThreatPreview returns tactical preview for combat nodes and null for non-combat nodes across packs', () => {
  for (const packId of packs) {
    const content = loadContent(packId);
    const acts = content.roster?.acts || [];
    for (let act = 1; act <= acts.length; act++) {
      for (const nodeType of ['battle', 'elite', 'boss']) {
        const preview = nodeThreatPreview(content, act, nodeType);
        assert.ok(preview, `${packId} act ${act} ${nodeType} should return a preview`);
        assert.equal(preview.nodeType, nodeType);
        assert.equal(preview.act, act);
        assert.ok(preview.tier >= 1 && preview.tier <= 3);
        assert.ok(typeof preview.label === 'string' && preview.label.length > 0);
        assert.ok(typeof preview.summary === 'string' && preview.summary.length > 0);
        assert.ok(Array.isArray(preview.goals));
        assert.ok(Array.isArray(preview.tactics));
      }
      for (const nonCombat of ['shop', 'rest', 'event', 'whiteboard']) {
        assert.equal(nodeThreatPreview(content, act, nonCombat), null);
      }
    }
    assert.equal(nodeThreatPreview(content, 99, 'battle'), null);
  }
});

test('intel helpers do not consume run RNG or alter replay determinism', () => {
  const content = loadContent('enterprise');
  const init = { seed: 'intel-det-1', doctrine: 'architect', assurance: 1 };
  const runA = R.newRun(content, init);
  const rngBefore = JSON.stringify(runA.rng);

  const boss = actBossIntel(content, runA.act);
  for (const c of runA.deck) cardCountersBoss(content, c.id, boss);
  for (const steps of runA.map) for (const opts of steps) for (const o of opts) nodeThreatPreview(content, runA.act, o.type);

  assert.equal(JSON.stringify(runA.rng), rngBefore);
  const runB = R.newRun(content, init);
  assert.deepEqual(runA.map, runB.map);
  assert.deepEqual(runA.rng, runB.rng);
});
