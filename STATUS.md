# Status (ready)

## Goal
Keep `adversary` on the latest `groundhog-agency` (Spec #117) harness and ready for the next backlog cycle.

## In flight
- Local working tree holds the Spec #117 harness upgrade (`.agents/`, `.claude/`, `AGENTS.md`) plus this `STATUS.md` update — awaiting maintainer commit/PR/merge to `main`.

## Waiting on you
- Ship protected-path Spec #117 harness upgrade to `main` via PR.
- Decide on two open Draft PRs from ~1 month ago:
  - PR #4 (`claude/loving-cerf-ccb95a`): Static GitHub Pages playtest build with in-game feedback (needs `.github/workflows/pages.yml` added manually).
  - PR #2 (`claude/fix-dev-server-port`): Fix dev server crash (`NaN` port when `--port` is omitted).

## Decisions
- Preserved `claude/loving-cerf-ccb95a` (local tracking branch for open Draft PR #4) and remote `claude/fix-dev-server-port` (Draft PR #2).
- Verified `install.py --check .` (`ok: no drift`) and `install.py . --migrate-workspaces --dry-run` (`ok: workspace migration already clean`).

## Next
- Commit and merge the Spec #117 harness upgrade PR, then run `/spec <idea>` to create the next tickets.
