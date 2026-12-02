// Pure, deterministic campaign intelligence helpers: Act Boss Intel, Counter-Boss matching, and Map Node Threat Previews.
// No I/O, no Math.random, never mutates `content` or touches run RNG.
import { compileDeck } from './tactics.js';

const IGNORED_MITS = new Set(['M1055', 'M1056', 'M0816']);
const COMBAT_NODES = new Set(['battle', 'elite', 'boss']);
const PREP_TACTICS = new Set(['reconnaissance', 'resource-development']);

function deckFor(content, advId, tier) {
  const adv = content?.adversaries?.[advId];
  if (!adv?.techs?.length) return [];
  const meta = content?.adversaryMeta?.[advId] || {};
  return compileDeck(adv, {
    tier: tier || meta.tier || 3,
    assessed: meta.assessed || [],
    techTable: content?.techs || null
  });
}

function mitigationName(content, id) {
  const table = content?.mits || content?.mitigations || {};
  return table[id]?.n || table[id]?.name || id;
}

/**
 * Resolve the current Act's Boss metadata and top 3 MITRE ATT&CK counter-mitigations
 * ranked by frequency across the boss's adversary deck techniques.
 */
export function actBossIntel(content, act) {
  const idx = Number(act) - 1;
  if (!Number.isInteger(idx) || idx < 0) return null;
  const actDef = content?.roster?.acts?.[idx];
  const bossId = actDef?.boss;
  if (!bossId) return null;

  const adv = content.adversaries?.[bossId] || null;
  const meta = content.adversaryMeta?.[bossId] || {};
  const tier = actDef.tiers?.boss || meta.tier || 3;
  const goalKey = meta.goal || null;
  const goalDef = goalKey ? content.tuning?.goals?.[goalKey] || null : null;

  const deck = deckFor(content, bossId, tier);
  const sources = deck.length
    ? deck.map(c => c.mit || [])
    : (adv?.techs || []).map(t => t.m || t.mit || []);

  const counts = new Map();
  for (const list of sources) {
    for (const m of list) {
      if (!m) continue;
      counts.set(m, (counts.get(m) || 0) + 1);
    }
  }

  let entries = [...counts.entries()].filter(([id]) => !IGNORED_MITS.has(id));
  if (!entries.length) entries = [...counts.entries()];

  const topMitigations = entries
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([id, count]) => ({ id, name: mitigationName(content, id), count }));

  return {
    id: bossId,
    act: idx + 1,
    actName: actDef.name || `Act ${idx + 1}`,
    name: meta.name || adv?.name || bossId,
    goal: goalKey,
    goalName: goalDef?.name || goalKey || null,
    goalIcon: goalDef?.icon || 'target',
    goalBlurb: goalDef?.blurb || '',
    icon: meta.icon || 'crown',
    color: meta.color || '#ff5470',
    motive: meta.motive || '',
    topMitigations
  };
}

/**
 * Return matching boss top-mitigation IDs (e.g. ['M1032']) when a card's
 * `mit` or `aug.mit` list directly counters the Act Boss's top counter-mitigations.
 */
export function cardCountersBoss(content, cardId, bossIntel) {
  if (!content || !cardId || !bossIntel?.topMitigations?.length) return [];
  const card = typeof cardId === 'string' ? content.cards?.[cardId] : cardId;
  if (!card) return [];

  const cardMits = new Set([...(card.mit || []), ...(card.aug?.mit || [])]);
  if (!cardMits.size) return [];

  const matched = [];
  for (const m of bossIntel.topMitigations) {
    if (m?.id && cardMits.has(m.id) && !matched.includes(m.id)) matched.push(m.id);
  }
  return matched;
}

/**
 * Return a concise tactical preview for combat nodes ('battle', 'elite', 'boss')
 * based purely on the Act roster without consuming run RNG.
 */
export function nodeThreatPreview(content, act, nodeType) {
  if (!COMBAT_NODES.has(nodeType)) return null;
  const idx = Number(act) - 1;
  if (!Number.isInteger(idx) || idx < 0) return null;
  const actDef = content?.roster?.acts?.[idx];
  if (!actDef) return null;

  const adversaryIds = nodeType === 'boss'
    ? (actDef.boss ? [actDef.boss] : [])
    : (actDef[nodeType] || []).filter(Boolean);
  if (!adversaryIds.length) return null;

  const tier = actDef.tiers?.[nodeType] ?? (nodeType === 'boss' ? 3 : nodeType === 'elite' ? 2 : 1);

  const goalCounts = new Map();
  const tacticCounts = new Map();

  for (const id of adversaryIds) {
    const meta = content.adversaryMeta?.[id] || {};
    if (meta.goal) goalCounts.set(meta.goal, (goalCounts.get(meta.goal) || 0) + 1);

    const deck = deckFor(content, id, tier);
    for (const c of deck) {
      if (!c.tactic || PREP_TACTICS.has(c.tactic)) continue;
      tacticCounts.set(c.tactic, (tacticCounts.get(c.tactic) || 0) + 1);
    }
  }

  const goals = [...goalCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([id]) => {
      const g = content.tuning?.goals?.[id];
      return { id, name: g?.name || id, icon: g?.icon || 'target' };
    });

  const tactics = [...tacticCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 2)
    .map(([id]) => ({ id, name: content.tactics?.[id]?.name || id }));

  const goalNames = goals.map(g => g.name);
  const tacticNames = tactics.map(t => t.name);

  let label;
  let summary;
  if (nodeType === 'boss') {
    const bossMeta = content.adversaryMeta?.[adversaryIds[0]] || {};
    const bossName = bossMeta.name || content.adversaries?.[adversaryIds[0]]?.name || adversaryIds[0];
    label = goalNames[0] || tacticNames[0] || bossName;
    const parts = [`${bossName} (Tier ${tier})`];
    if (goalNames[0]) parts.push(`Goal: ${goalNames[0]}`);
    if (tacticNames.length) parts.push(`Tactics: ${tacticNames.join(', ')}`);
    summary = parts.join(' · ');
  } else {
    label = goalNames.length
      ? goalNames.slice(0, 2).join(' / ')
      : (tacticNames[0] || `Tier ${tier}`);
    const parts = [`Tier ${tier}`];
    if (goalNames.length) parts.push(`Goals: ${goalNames.join(', ')}`);
    if (tacticNames.length) parts.push(`Tactics: ${tacticNames.join(', ')}`);
    summary = parts.join(' · ');
  }

  return {
    nodeType,
    act: idx + 1,
    tier,
    adversaryIds: [...adversaryIds],
    goals,
    tactics,
    label,
    summary
  };
}
