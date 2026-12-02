# Playtest lab (automated balance and QA)

`lab/` is a deterministic simulation rig built on the same engine that runs in the browser and the local API. It tests whether the game is fair, whether skill changes outcomes, and whether any rule invariant breaks. Every run is seeded as a function of `(content, seed)`, so findings reproduce and compare cleanly across balance changes using common random numbers.

```bash
node lab/cli.mjs ladder --n 40 --scenarios all   # full runs by skill, doctrine and scenario
node lab/cli.mjs adversaries --n 40              # per-adversary win rate at realistic decks, by skill
node lab/cli.mjs cards --n 60                    # card power by paired ablation
node lab/cli.mjs relics --n 80                   # relic power by paired ablation
node lab/cli.mjs fuzz --n 200                    # random legal/illegal actions + invariants + replay equality
node lab/tune.mjs --n 24 [--apply]               # calibrate goals and per-adversary knobs to target win rates
node lab/report.mjs                              # lab/out/report.html (heat maps, intervals, flags)
```

## Agents (the skill ladder)

| Skill | What it is | Role |
|---|---|---|
| `random` | Uniform over legal plays, ends turn at random | The floor. A good game crushes it. |
| `novice` | Heuristic with large score noise, skips turns, holds no consumables | A first-hour player |
| `standard` | Heuristic that reads the briefing (adversary mitigations, goal, intent), values reveals and evictions by goal relevance, holds consumables for emergencies | An attentive player |
| `sharp` | Same heuristic with almost no noise | A careful player |
| `lite` | Monte-Carlo planner with 4 candidate plays, 2 rollouts, and one adversary turn of lookahead | Cheap planner used in the skill-expression check |
| `expert` | Determinised Monte-Carlo planner: for each candidate play it clones the battle, re-seeds future randomness, finishes with the `sharp` policy, and averages outcomes | Skill ceiling |

The expert sees hidden footholds and the adversary's current hand, making it an upper bound on performance rather than a human proxy. It is also about 150x slower, so it runs on smaller samples. Run-level agents (`lab/agents/run.mjs`) add map routing, card picks that balance the deck and cover the act's mitigations, shop spending, rest and upgrade choices, event scoring, and whiteboard accuracy.

By default, `ladder` runs `random`, `novice`, `standard`, and `sharp`. `lite` and `expert` require `--skills`:

```bash
node lab/cli.mjs ladder --n 40 --scenarios all --skills standard,sharp,lite,expert
```

`expert` takes minutes even on small samples. As a rough guide, `--n 1` on one scenario with `standard,lite,expert` took about two minutes in a test run, so keep `--n` small and restrict to one scenario when including it. The `adversaries` command defaults to `random,standard,sharp`, also controlled by `--skills`, and draws fewer samples for `expert`.

## What it measures

- Skill ladder: full-run win rates per skill with 95% Wilson intervals, per assurance level (`--assurance 0..3`). Targets for the default level (ML1, "the intended experience"): random at most 2%, novice 10-20%, standard 35-45%, sharp at least 5pp above standard, expert 60% or more. Training (ML0): novice 60-80%, standard 80-90%. ML2: standard 25-35%. ML3: standard 12-20% with sharp above standard. Because players are practitioners and students, the default level aims for an attentive player to win about two runs in five, leaving the 15-20% curve for ML3.
- Adversary matrix: win rate by adversary and skill with *realistic* decks (`lab/decks.mjs` builds the deck a player holds by act and node). Flags mark easy (standard above 95%), brutal (standard below 25%), and flat (sharp minus random under 15pp, meaning play barely changes the outcome).
- Card and relic power: paired ablation on identical seeds with one slot swapped for the card, reporting win-rate lift with a confidence interval.
- Loss causes: splits losses across goal, resilience, and crown-jewel failure so you can tell whether a clock or attrition is responsible.
- Where runs die: pass rate by act and node (battle, elite, boss).

## Calibration

`lab/tune.mjs` minimises squared error between simulated win rates and a target table (`TARGET`, by act and node) across every `(scenario, act, node, adversary, tier)` appearance in every pack roster. Stage G sets one need-offset per goal kind; stage A calibrates per-adversary knobs (`goalNeed`, `energy`, `power`, `exposure`) within narrow bounds so global rules drive difficulty. Adversaries that hit the edge of their range get flagged as structural issues. Passing `--apply` writes `scripts/balance.json`; `gen-meta.mjs` and `gen-adversary-meta.mjs` merge it into `content/core` as committed, reviewable data.

Other global knobs live in `tuning.balance` (`wardAdd`, `detectStrAdd`, `detectNAdd`, `evictAdd`, `healAdd`, `shieldAdd`) and in tier tables. You can test any content override without editing files by passing `overrides` (tuning, adversaryMeta, cards, doctrines) to `getContent` in `lab/sim.mjs`.

## QA

`lab/fuzz.mjs` plays random legal moves and deliberately illegal ones against every pack. After each action it verifies finite numbers, hit points in range, every card in exactly one zone, slot limits respected, illegal actions rejected without mutating state, JSON-serialisable state, termination, and replay equality on the action log. The first run caught a real bug where a replaced policy stayed listed as in play.

## Reading results honestly

- Bots are approximations of human play. Use the ladder for shape (monotonic and steep) and the matrix for outliers, then play the outliers yourself.
- Targets are design choices; change them in `TARGET` when the design intent changes.
- `standard` and `sharp` share a policy; the gap to `expert` shows how much room a human has to beat the heuristic.

## Balance pass (current baseline)

Rule baseline (`scripts/balance.json`): hand 6, ward +1, detection reach +1, adversary energy +2, rounds +2, adversary exposure -3, count-mode goals, no goalAI. Per-adversary goal clocks, energy, power, and exposure come from `node lab/tune.mjs --n 30 --apply`, followed by `node lab/adjust.mjs <adversaries.log> --apply` to nudge outliers from the adversary matrix.

Full-run clear rate (enterprise, fresh seeds, n=100 per skill, 95% Wilson interval, measured 2026-10-13): ML1 random 0% [0-4], novice 18% [12-27], standard 39% [30-49], sharp 36% [27-46]; ML0 novice 76%, standard 85%, sharp 91%; ML2 novice 22%, standard 31%, sharp 34%; ML3 (current rules; the ML3 tuning proposed in [DESIGN_REVIEW_3.md](DESIGN_REVIEW_3.md) is not applied) novice 3%, standard 3%, sharp 6%.

### What the doctrine experiments (`lab/doctrine.mjs`) showed

- Hero powers do not move win rates: capping Contain at cost 2, +1 Harden, and +1 Failover left every doctrine's standard clear rate unchanged to the percentage point, falsifying the design-review hypothesis that powers drove the spread.
- The Runbooks relic (first Respond card each round -1) accounted for most of the responder's lead: swapping it out dropped responder from 82% to 45%. It now never reduces a card below 1 (82% to 55%).
- Starting resilience is a strong lever (about 1.4pp per HP at the margin). Architect 60, phoenix 58, governor 44, hunter 36, and responder 30 produces a standard-skill spread of 22-47% (down from 6-68%).

### Mechanics ablation (standard agent, one capability banned)

Evict -8pp, isolate -7pp, detect -6pp. Ward, heal, policies, augments, intel, and consumables sit within ±1.5pp, so they are inert at the margin for this bot, which is the main source of low decision depth. At ML3 (paired, 170 battles per arm) banning Protect cards raised the standard bot's win rate by 10.6pp ±7.9; see [DESIGN_REVIEW_3.md](DESIGN_REVIEW_3.md) B1. That ML3 arm came from a scratch script outside the repo because `mechanics` hard-codes ML1 (`lab/cli.mjs` line 43), so the number cannot be reproduced from the CLI until it gains an `--assurance` flag.

### Skill expression

Standard to sharp is +6pp, -3pp, and +3pp at ML0, ML1, and ML2 (n=100, intervals overlap), and `lite` equals `standard` at ML1 (n=50). Novice to standard is +9 to +21pp. Better play than the heuristic has not been demonstrated. The three ML1 counts at n=50 are identical (21 of 50 each) and have not been checked, so treat the `lite` result as provisional. See [DESIGN_REVIEW_3.md](DESIGN_REVIEW_3.md) for retain-1 and the ML3 power finding.

### Known outliers

Adversaries still under 65% for standard: G0007, G0129 (Mustang Panda), C0028, C0024, and C0063 (Poland wiper). Their goal-clock knobs are at or near their limits, pointing to a structural cause (destroy and disrupt payoffs against few defender answers). About 15 T1/T2 adversaries let the random agent win 85% or more of the time because they never threaten a developed deck.
