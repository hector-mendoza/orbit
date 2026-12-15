# Changelog

All notable changes to Orbit are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [0.3.5] - 2026-12-15

### Added

- Opt-in **Codex CLI** status source (`sources/codex.json`) via `install.sh --with-codex` /
  `install-codex-hooks.py`, with writer tests and README docs (#60).
- Idle / long-working **Avatar Lab pose variety** (catalogue cycling; optional rare spin) (#63).
- Tray click actions: **Open project**, **Reveal in Finder/Explorer**, **Copy path**, and **Poke**.
  Primary click still opens the project; **Alt-click** pokes without opening (#61).
- Optional **done/waiting chime** and **OS notifications** (off by default; tray toggles) (#62).

## [0.3.4] - 2026-12-12

### Added

- **Blocked** and **failed** status states (hooks, merge, Avatar Lab mapping, chip glow) (#50).
- **Cubee** and **Cloudee** Avatar Lab skins (#51).
- Claude/Cursor **source glyph flash** when the merge winner switches (#52).
- Per-skin **color studio** for remapping paints (#47).
- CI guards: skin catalogue/tray generation (#42), version alignment (#43), window geometry (#44),
  webview constraints (#45), and removed features (#46).

### Changed

- Visual polish for movement, Working mode, and the text chip (#40).
- Removed the glow disc behind the pet (#48).

### Notes

- Release workflow still builds a draft via `tauri-action`, then a final job publishes once
  macOS / Windows / Linux assets are uploaded (avoids an empty public release like v0.3.3).

## [0.3.3] - 2026-12-04

### Added

- **Clover** Avatar Lab skin (lavender/plum palette), registered in skins + tray.

### Changed

- Richer avatar state mapping across working/waiting/done/idle.
- Transition gestures on key status edges, with calmer settle timing for idle/waiting.

## [0.3.2] - 2026-12-03

### Changed

- **Compact size** remounts the Avatar Lab pet at ~100px (not just a smaller HUD/window).
- **Pin to edge** tray submenu tucks the pet against left/right/top/bottom; hover reveals
  from the edge, click undocks. Drag-to-edge docking still works (including corners).

## [0.3.1] - 2026-12-03

### Fixed

- **Black / empty Avatar Lab skin** on macOS: CSP now allows `'unsafe-eval'` (needed by
  AJV/codegen in `createAvatar`), WKWebView gets a transparent window background, SVG
  drop-shadow filters are removed (they painted black layers), and confetti uses a
  lazy canvas under the avatar. Optional `ui-debug` HUD for skin mount failures.

## [0.3.0] - 2026-12-03

### Added

- **Avatar Lab skins** — Moony, Loaf, Boo, Ink, Jelly, Spark (procedural SVG via
  [@bible-strong/avatar-web](https://github.com/smontlouis/bible-strong-avatar-lab)).
  Heads follow the pointer. Orbit states map to the shared catalogue
  (`working` / `waiting` / `happy` / `sleeping`).
- Repo hygiene: `AGENTS.md`, Cursor rules/agents, PR templates, dependency bumps.

### Changed

- Larger avatar, muted glow; HUD shows **working** only while an agent is working
  (no project name / token readout). Display names follow the OS language
  (Spanish labels when `es`).

### Removed

- Puff / wisp skin.
- Dead **Hide project name** tray option and frontend wiring.
- Token accumulation in the status writer (`usage.json` / `tokens` / `tokens_total`).

## [0.2.0] - 2026-11-22

### Added

- **Cursor agent support** via [Cursor lifecycle hooks](https://cursor.com/docs/hooks). `install.sh` registers user hooks in `~/.cursor/hooks.json` that call the same status writer as Claude Code.
- **Pluggable status sources** — each integration writes `~/.claude-orb/sources/<source>.json`; the app merges by freshest timestamp (Claude Code + Cursor today, more sources later).
- `scripts/orbit_status_writer.py` and unit tests (`scripts/test_orbit_status_writer.py`).
- **GitHub Actions release builds** for Windows (x64) and Linux (AppImage/deb) in addition to the existing macOS universal DMG.

### Changed

- README overhaul: clearer pitch, features, per-OS install, session detection, config, troubleshooting.
- `update-status.sh` accepts an optional `source` argument (`claude-code` default, `cursor` for Cursor hooks).
- Version aligned across `package.json`, `Cargo.toml`, and `tauri.conf.json`.

### Notes

- Cursor hook commands use `bash` (Git Bash or WSL on Windows). Cloud agents on remote VMs update status on that machine, not your desktop — local Cursor IDE sessions are what Orbit reflects on your machine.
- Release artifacts are **unsigned** (same as before on macOS). Draft releases are created when a `v*` tag is pushed; maintainers publish from GitHub after review.

## [0.1.1] - prior

Initial public release with Claude Code hook integration, multiple skins, growth curve, and macOS release workflow.

[Unreleased]: https://github.com/hector-mendoza/orbit/compare/v0.3.3...main
[0.3.3]: https://github.com/hector-mendoza/orbit/compare/v0.3.2...v0.3.3
[0.3.2]: https://github.com/hector-mendoza/orbit/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/hector-mendoza/orbit/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/hector-mendoza/orbit/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/hector-mendoza/orbit/compare/v0.1.1...v0.2.0
