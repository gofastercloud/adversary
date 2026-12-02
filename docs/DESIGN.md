# Design

## One-paragraph pitch

ADVERSARY combines Slay the Spire pacing, Hearthstone's persistent board, Balatro's run structure, and real adversary tradecraft. Each battle is a two-sided card game played over an organisation's assets. You deploy controls onto assets where they stay in play, the adversary telegraphs an intent each turn, and hidden footholds sit on your assets until you find and evict them. The adversary wins by reaching its goal or draining your Resilience. You win by burning its operation (Exposure) or surviving the round limit.

## The defender taxonomy: 36 cards = NIST CSF 2.0 function × STRIDE property

| | Spoofing | Tampering | Repudiation | Disclosure | DoS | Elevation |
|---|---|---|---|---|---|---|
| **Govern** | policy | policy | policy | policy | policy | policy |
| **Identify** | intel | intel | intel | intel | intel | intel |
| **Protect** | ward | ward | ward | ward | ward | ward |
| **Detect** | monitor | monitor | monitor | monitor | monitor | monitor |
| **Respond** | evict | evict | evict | evict | evict | evict |
| **Recover** | heal | heal | heal | heal | heal | heal |

The CSF function determines what a card does (Govern enacts a persistent policy, Identify gathers intel, Protect adds a ward, Detect places a monitor, Respond evicts footholds, Recover heals or adds aegis). The STRIDE property determines which attack class it wards. Cards come in five types: control, action, policy, augment, and status. Sector packs re-skin the 36 cells (names, lessons, and links) while keeping the mechanics identical.

## Real data drives the numbers

- Wards: a control gains +1 when its ATT&CK mitigation list (`mit`) overlaps the attacking technique's mitigations (STIX `mitigates`), when it cites a NIST 800-53 control that CTID maps to the technique, or (for AWS cards) when CTID scores it as covering the technique (+1 for minimal or partial, +2 for significant). Each control contributes at most one bonus, capped at two per attack.
- Augments (boost cards such as FIDO2 on MFA or post-quantum crypto on encryption) carry `resists` techniques with a +3 counter. The validator only accepts an ATT&CK-backed `resists`; anything else requires an `expert` mapping with a citation (EMB3D mitigations work this way, with EMB3D's maturity tier setting rarity and cost).
- Adversary decks are compiled from ATT&CK groups and campaigns together with their software. Dossier observables list behaviours (command lines, filenames) and omit IPs, hashes, and URLs because indicators rot.
- Baseline tradecraft: each battle draws a few commodity techniques at random, weighted by prevalence (70% ATT&CK group breadth, 30% frequency in documented incidents from CTID's Attack Flow corpus). Payoffs never come from baseline tradecraft; they come from the adversary's signature or goal.
- Goals make the adversary's objective explicit and give groups with no impact techniques a win condition.

## Adversary goals (win conditions)

| Goal | Rule | Teaches |
|---|---|---|
| Pre-position | +1/turn while it holds an *undetected* foothold on OT, servers, identity, or data; -1 otherwise | Dwell time is the damage |
| Sell access | Breach if undetected footholds sit on 5 assets at once | Brokers monetise breadth |
| Steal data | Successful exfiltrations score (jewel ×2) | Exfil-only extortion ignores backups |
| Encrypt & extort | Successful strikes score | Attackers remove recovery first, so protect recovery |
| Destroy | Same as above, fewer needed | Wipers have no key |
| Disrupt service | Strike, impair, or inhibit; OT or jewel ×2 | Safety and availability come first |
| Steal money | Only crown-jewel hits score | Dual control and out-of-band checks |
| Hijack resources | ≥2 undetected footholds for several turns | Cloud abuse shows up in bills before SIEM alerts |

Goal progress is always visible. Detection and isolation matter because only *undetected* footholds count for the dwell rules.

## Consumables and "expert knowledge" cards

These cards teach operational trade-offs with no technique mapping behind them. `consume: 'battle'` exhausts the card for the current fight; `'run'` spends it for the rest of the run. Examples include Activate Security Retainer, Disable System (isolates and purges at 3 integrity cost, with lesson text covering OT safe-state), Restore from Backup (full rebuild only if a working recovery control is on the board), Engage Breach Counsel, and ISAC/ACSC Tip-off.

## Meta-progression

- Run: 3 acts of map nodes (battle, elite, boss, shop, rest, event, whiteboard), relics, five doctrines (Zero Trust Architect, Threat Hunter, Resilience Engineer, GRC Lead, Incident Commander), and card maturity from ML1 to ML3.
- Assurance levels 0 to 3 (Training, ML1, ML2, ML3) scale difficulty.
- Whiteboard: STRIDE-per-element threat modelling on a data-flow diagram. Each pack includes two DFDs of 8 scenarios.
- TTX mode: facilitator-style exercises with timed injects, decisions rated best, ok, or poor with lessons, and scored objectives.
- Progress: clearance XP, a codex (adversaries, techniques, controls), 137 achievements (22 hidden), and a daily challenge. The daily challenge shows a running count of dailies completed and your best daily score; the count never resets.

## Determinism and verification

The engine is a pure function of `(content, seed, actions)`. A run's action log replays identically; the server replays it to verify the score and rejects tampered, truncated, or mismatched-content logs via a content fingerprint. The RNG is counter-based per named stream so new features do not reshuffle existing streams.

## Educational model

Every card, relic, event, scenario, and decision carries a `lesson` and 2 to 6 `refs`. The UI shows *why* an attack was stopped (a ward breakdown with sources) and telegraphs the adversary's intent before it lands. Gameplay interpretations are labelled plainly: assessed intents are marked as such, goals are editorial, and technique-to-STRIDE mapping is a heuristic.

## Balance model

Difficulty is data, calibrated by simulation (see [PLAYTEST_LAB.md](PLAYTEST_LAB.md)):

- Global shape: goal clocks (`tuning.goals.*.need` per tier), tier tables (energy, hand, exposure, rounds), and starting resilience.
- Global card knobs (`tuning.balance`): `wardAdd`, `detectStrAdd`, `detectNAdd`, `evictAdd`, `healAdd`, and `shieldAdd`, applied at content build time.
- Per-adversary residuals (`adversaryMeta[id].balance`): `goalNeed`, `energy`, `power`, and `exposure`. These stay small so the threat's goal and techniques shape difficulty.
- Targets: per node, a standard-skill player with a realistic deck should beat normal fights about 90-96% of the time, elites 80-90%, and bosses 70-88% depending on the act. Full-run targets are set per assurance level (see [PLAYTEST_LAB.md](PLAYTEST_LAB.md)): at ML1, standard 35-45%; at ML3, standard 12-20%. Sharper play and the expert planner should score materially higher. Random play clears about 0% of full runs, though it wins about 60% [56-65] of single battles with a developed deck at ML1 (`node lab/cli.mjs adversaries --n 10 --skills random`, n=470 battles), so "random almost never clears a fight" no longer holds for single fights.
- Calibrated numbers live in `scripts/balance.json` and merge into `content/core` during generation, so balance changes go through normal code review.
