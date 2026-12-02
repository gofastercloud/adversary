// Ward-vs-power read-out and threat trajectory for the telegraphed move (design review S3 / Phase 2B).
// Pure: no DOM, no RNG, no state writes.
// The ward is the engine's own wardFor(), called the way scoreOption() and resolveAdv() call it. The power is the card
// power the intent panel shows (intentView), so the numbers match the intent readout.
import { wardFor } from '../../engine/battle.js';

export const STRIDE_WORD = { S: 'Spoofing', T: 'Tampering', R: 'Repudiation', I: 'Information disclosure', D: 'Denial of service', E: 'Elevation of privilege' };

// Intent kinds that meet the asset's ward in resolveAdv(). prep, arm, persist, evade, map, stage and beacon never do.
// creds is left out: against identity assets it reduces damage rather than blocking, so holds/breaks would mislead.
const WARD_KINDS = new Set(['breach', 'escalate', 'disable', 'spread', 'exfil', 'strike', 'impair', 'inhibit']);

/**
 * Returns the lateral-movement or target trajectory for a visible intent, or null.
 * Works at intel >= 1 whenever the target asset is known.
 */
export function threatTrajectory(content, b, intent) {
  if (!intent || intent.level < 1 || !intent.asset || !b.adv?.intent) return null;
  const to = intent.asset;
  const fid = b.adv.intent.fid;
  const rawFrom = intent.from || (intent.kind === 'spread' && fid ? (b.footholds.find(f => f.id === fid)?.asset || null) : null);
  const from = rawFrom && rawFrom !== to ? rawFrom : null;
  const key = from ? [from, to].sort().join('|') : null;
  return { from, to, key, kind: intent.kind };
}

/**
 * Returns the chip model for the targeted asset, or null.
 * Needs target asset, STRIDE class, and power to be visible on `intent` (e.g. B.intentView() at level 3).
 */
export function intentWard(content, b, intent) {
  if (!intent || intent.level < 1 || !intent.asset || intent.power == null || !WARD_KINDS.has(intent.kind) || !STRIDE_WORD[intent.stride] || !b.adv?.intent) return null;
  const card = b.adv.cards[b.adv.intent.uid];
  if (!card) return null;
  const ward = wardFor(content, b, intent.asset, card, { useCreds: card.kind === 'spread' }).total;
  const power = intent.power;
  const diff = ward - power;
  const diffText = diff > 0 ? `+${diff}` : String(diff);
  const holds = ward >= power;
  const s = intent.stride, word = STRIDE_WORD[s], state = holds ? 'holds' : 'breaks';
  const aria = `${word} ward ${ward} versus attack power ${power}: ${state}`;
  return {
    asset: intent.asset, stride: s, word, ward, power, diff, diffText, holds,
    long: `${s} ward ${ward} vs power ${power}`,
    wardDiff: `Ward ${ward} vs Power ${power} (${diffText})`,
    short: `${s} ${ward}${holds ? '>=' : '<'}${power}`,
    aria,
    tip: `${aria}. ${holds ? `Your ${word} ward already stops this attack.` : `Add ${word} ward to this asset to block it.`}`
  };
}

/**
 * Combined threat trajectory and ward-diff summary for intel >= 1 when the target asset is known.
 */
export function intentWardSummary(content, b, intent) {
  const trajectory = threatTrajectory(content, b, intent);
  if (!trajectory) return null;
  const rawWard = intentWard(content, b, intent);
  const ward = rawWard ? { ...rawWard, long: rawWard.wardDiff } : null;
  return {
    asset: trajectory.to,
    from: trajectory.from,
    edgeKey: trajectory.key,
    kind: trajectory.kind,
    trajectory,
    ward
  };
}
