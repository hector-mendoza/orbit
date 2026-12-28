# Orbit — agent guidance

Desktop pet (Tauri 2 + static JS) that mirrors Claude Code / Cursor hook status from
`~/.claude-orb/`. Keep changes small, local, and verifiable.

## Commands

```bash
npm install
npm run preview          # http://localhost:4317 — browser loop for UI
npm run gallery          # same server; open /gallery.html
npm run vendor:avatar    # rebuild src/vendor/avatar-web.js after package bumps
npm run test:status      # python status-writer tests
npm run check:js         # node --check on src/*.js and scripts/*.mjs
npm run lint:rust        # fmt + clippy -D warnings
npm run install-hooks    # Claude Code + Cursor hooks (add --with-codex for Codex CLI)
npm run dev / build      # Tauri
```

## Architecture

| Layer | Path | Role |
| ----- | ---- | ---- |
| Renderer | `src/` | Transparent orb UI (`orb.js`, `dock.js`, skins, vendor avatar) |
| Characters | `src/characters/*.avatar.json` | Avatar Lab procedural skins |
| Native shell | `src-tauri/` | Tray, config, status merge, window chrome |
| Hooks | `scripts/update-status.sh`, `orbit_status_writer.py`, `install.sh` (+ opt-in `install-codex-hooks.py`) | Write `~/.claude-orb/sources/<source>.json` |

Status merge picks the freshest `timestamp` across sources + legacy `status.json`.
States: `working` | `waiting` | `blocked` | `failed` | `done` | `idle`. Map to Avatar Lab via
`AVATAR_STATE` in `src/config.js`. Chip glow for `working` / `waiting` / `blocked` / `failed`.

## Conventions

- Prefer `npm run preview` before `npm run dev` for visual work.
- Skins: add the character file and one `src/skins.js` entry. Tray copy is generated.
- After bumping `@bible-strong/avatar-web`, run `npm run vendor:avatar` and commit the
  vendor file; CI diffs it.
- Hook scripts must exit `0` on every path and write atomically.

## PR expectations

- Say what you ran (`preview` / `dev` / tests) and check all status states for UI changes.
- Skin PRs: validate with `@bible-strong/avatar-core`, attach a screenshot, confirm
  default + compact sizes and pointer follow.
- Match surrounding style; comment *why*, not what.

## Enforced rules

| Rule | Enforced by |
| --- | --- |
| One skin catalogue (`src/skins.js`). Tray labels are generated; the gallery and README follow `SKIN_ORDER`. Each skin's `palette` lists every paint under primary, secondary, or accent. | `npm run check:skins` (`npm run gen:skins` rewrites `src-tauri/src/skins_catalog.rs`) |
| Release version matches across `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, and `src-tauri/tauri.conf.json`. | `npm run check:versions` |
| `tauri`, `tauri-build`, and `tauri-plugin-autostart` are tilde-pinned to the locked minor. A bare `"2"` lets Dependabot describe a patch while the lock jumps minors. | `npm run check:tauri-pin` |
| Normal window size matches between `DOCK.normalW`/`normalH` in `src/dock.js` and the orb window in `src-tauri/tauri.conf.json`. Copied sizes in agent docs fail the check. | `npm run check:geometry` |
| `DOCK_SNAP_EDGES` in `src/dock.js` matches `is_valid_dock_edge` in Rust (except `"none"`). | `npm run check:dock-edges` |
| Source ids are canonicalized only by `normalize_source_id` in `src-tauri/src/lib.rs` and ride on `status.source`. Known agent ids live in `AGENT_SOURCES` in `src/config.js`; HUD glyphs live in `SOURCE_GLYPH` with the same keys. No top-level payload copy, no second alias in the UI, and `src/orb.js` must not re-list the catalogue. | `npm run check:source` |
| No persistent `<canvas>`, no CSS `filter`, confetti stays under the avatar, CSP `script-src` includes `'unsafe-eval'`, window clear color is transparent. | `npm run check:webview` |
| No token accumulation (`usage.json`, `tokens_total`, `accumulate_tokens`) and no hide-project toggle (`hide_project`, `hide-project`, `hideProject`). | `npm run check:removed` |
| Status names agree: `STATE_ORDER` in `src/config.js`, `VALID_STATES` in `scripts/orbit_status_writer.py`, and the maps in `config.js`. `CHIP_STATES` stays a subset. `src/orb.js` must not re-list them. | `npm run check:states` |
| Chime + OS notify eligibility (`done` / `waiting`) lives in `NOTIFY_STATES` in `src/config.js`, matches `NOTIFY_STATES` in `src-tauri/src/lib.rs`, and `src/alerts.js` must not define its own copy. | `npm run check:notify-states` |
| Codex `SessionEnd` and `Interrupt` hooks stay within the 3s timeout cap. A longer value makes Codex warn on every session start. | `npm run check:codex-hooks` |
| CI and release `setup-node` read `.nvmrc` via `node-version-file`, not literal `node-version` strings. | `npm run check:node` |
| `check:js` parse-checks every `src/*.js` and `scripts/*.mjs` and loads the `config` / `skins` / `confetti` module graph. CI must call `npm run check:js`, not a forked shell loop. | `npm run check:js`, `npm run check:ci-parity` |
| Claude / Cursor / Codex hook installers map events only to names in `STATE_ORDER`. | `npm run check:hook-states` |
| `PALETTE_ROLES` in `src/palette.js` matches `COLOR_ROLES` in `src-tauri/src/lib.rs`. | `npm run check:palette-roles` |
