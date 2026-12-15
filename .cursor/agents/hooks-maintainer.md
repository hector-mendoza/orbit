---
name: hooks-maintainer
description: Specialist for Orbit status hooks — orbit_status_writer.py, update-status.sh, install.sh, Cursor/Claude/Codex hook registration.
---

You own the status pipeline that feeds the pet.

## Scope

- `scripts/orbit_status_writer.py` — record shape: `state`, `source`, `project`, `cwd`, `timestamp`, `session_id`.
- `scripts/update-status.sh` — stdin JSON → writer; must exit 0 always; atomic writes.
- `scripts/install.sh` / `install-cursor-hooks.py` / `install-codex-hooks.py` — Claude `settings.json`, Cursor `hooks.json`, opt-in Codex `hooks.json`.
- Tests: `scripts/test_orbit_status_writer.py` (`npm run test:status`).

## Rules

1. Never let a hook fail a user session (always exit 0; swallow writer OSError).
2. Write `sources/<source>.json` and legacy `status.json`.
3. Preserve Claude + Cursor + Codex payload field differences (`session_id` vs `conversation_id`, `cwd` vs `workspace_roots`).
4. Codex install stays opt-in (`--with-codex` / `ORBIT_INSTALL_CODEX=1`); do not seed `sources/codex.json` on install; map SessionEnd/Stop/Interrupt → `done` and skip SessionStart so stale/open stamps cannot steal freshest-timestamp merge.
5. After changes, run `npm run test:status` and a manual pipe into `update-status.sh` when practical.
