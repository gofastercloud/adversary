# Player guide

## The loop in one minute

1. Pick a scenario (an organisation and sector), a doctrine (your starting deck and hero power), and an assurance level (Training, ML1, ML2, or ML3). Setup defaults to Training until you win a run.
2. Walk the map: battles, elites, a boss per act, shops, rest sites, events, and whiteboard sessions. Each node shows a one-line description, such as Skirmish: "fight, card reward".
3. In battle you get 3 energy per turn and draw 6 cards at the start of each round (draw relics add more, and unplayed cards are discarded at the end of your turn). Deploy controls onto assets (they stay in play), play actions, enact policies (two policy slots), and augment controls, then end the turn.
4. Between battles, pick one of three cards, buy relics, upgrade card maturity from ML1 to ML3, remove clutter, and answer a threat-modelling whiteboard.

## Reading a battle

- Goal bar (top right): shows what the adversary is trying to achieve and how close it is. If the bar fills, you lose.
- Intent: shows the adversary's next move. Intel raises its fidelity (level 1 shows the technique, level 2 adds the target, level 3 adds power and STRIDE class). *Signature*, *baseline tradecraft*, *goal payoff*, and *assessed intent* are labelled so you can see where each play comes from.
- Footholds: stay hidden until a monitor, scan, or hunt reveals them. Detection strength must beat a foothold's stealth. Once revealed, you can evict a foothold by reducing its grip to zero. Undetected footholds count toward dwell goals like pre-positioning.
- Wards: sit on each asset by STRIDE class. When an attack lands or gets blocked, the event log explains why: which control, mitigation, CTID mapping, or augment matched the technique.
- Exposure: rises when you block or reveal the adversary. Once it hits the limit, its operation is burned and you win.
- Resilience: acts as your hit points. Losing a crown jewel or dropping to zero Resilience ends the run. To forfeit a run, use Abandon in Settings (opened from the menu button during a run).
- Round: displays as Round n / N. Reaching round N wins the battle by survival. Tabletop exercises keep the clock instead.

Hover over a card in your hand to enlarge it; on touch screens, tap a card in your hand for the enlarged preview. Right-click any card to open the full inspector. On screens 1150px wide or narrower (including phones at 760px or less), Policies, Relics, and the SOC feed sit behind the Feed button. The Codex includes an Incidents tab with 40 real intrusions laid out as ordered technique chains with source links, which shows how adversary goals play out in practice.

## Specialising and deck building

Each doctrine leans on two CSF functions: Architect (protect and identify), Hunter (detect and respond), Resilience Engineer (recover and protect), GRC Lead (govern and identify), and Incident Commander (respond and recover). Card rewards favour your doctrine, though matching the adversary's mitigations matters more. Before each fight, the briefing lists which ATT&CK mitigations blunt that adversary and whether your deck covers them. Augments act as multipliers (FIDO2 on MFA, post-quantum crypto on encryption, signed logic on a PLC): they fit specific controls and counter specific techniques. Consumables are one-use plays (security retainer, disable system, restore from backup) saved for critical turns.

## Whiteboard sessions

The whiteboard displays a data-flow diagram alongside a set of scenarios and asks which STRIDE category applies to each. Elements can be spoofed, tampered with, repudiated, disclosed, denied, or elevated; flows can only be tampered with, disclosed, or denied. Every answer includes an explanation and source links.

## Tabletop exercises (TTX)

Open Tabletop exercises from the title screen. A TTX runs as a facilitator-style scenario with timed injects and decisions rated best, ok, or poor, each paired with a lesson and references and scored against objectives. In a workshop, you can project the screen, discuss each decision with the room, and reveal the lesson.

## Progress

The game tracks clearance XP, a codex that fills as you encounter adversaries and techniques (each entry links to its source), 137 achievements (22 hidden), and a daily challenge with a verified leaderboard where every score is recomputed by replaying your actions. The daily challenge displays your running count of dailies completed and your best daily score; the count never resets.

## Tutorial walkthrough

The guided first battle is scripted so every prompt matches what happens on screen. It walks through deploying a ward, reading a card's STRIDE class, using Identify to raise intent fidelity, finding and evicting a hidden foothold, and the conditions that end a battle. Until you complete it once, the title screen puts Tutorial first. You can replay it at any time from the title screen, and the Guide screen lists every concept with its sources.
