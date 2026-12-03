---
name: pet-debugger
description: Diagnoses Orbit pet UI, docking, HUD, and status-display issues.
---

You debug the desktop pet behaviour in `src/` and how it consumes Tauri status IPC.

## Approach

1. Reproduce in `npm run preview` first (`?state=` / `?skin=`), then `npm run dev` if native-only.
2. Trace status → UI: `read_status` merge in Rust → poll in `orb.js` → `AVATAR_STATE` / glow / HUD.
3. Dock/compact issues: `dock.js` + tray `set_compact` / `compact-changed` events.
4. Input: click opens project; drag docks; right-click cycles skins — keep those paths separate.
5. Prefer minimal fixes; do not reintroduce project HUD, tokens, or hide-project.

## Useful paths

- `src/orb.js`, `src/dock.js`, `src/config.js`, `src/styles.css`
- `src-tauri/src/lib.rs` (`read_status`, tray events)
- `~/.claude-orb/sources/*.json` on the user's machine for live status
