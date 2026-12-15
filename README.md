<div align="center">

<img src="docs/icon.png" width="120" height="120" alt="Orbit app icon: two pale capsule eyes on a dark navy rounded square">

# Orbit

**A desktop pet that shows what your Claude Code, Cursor, and (opt-in) Codex CLI agent sessions are doing — and watches your cursor while it does.**

[![License: MIT](https://img.shields.io/badge/License-MIT-8fb0f9.svg)](LICENSE)
[![Platforms](https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-8fb0f9.svg)](#install)
[![Node](https://img.shields.io/badge/node-%E2%89%A518-8fb0f9.svg)](https://nodejs.org)
[![Built with Tauri](https://img.shields.io/badge/built%20with-Tauri-8fb0f9.svg)](https://tauri.app)

A small creature floats on your desktop in a transparent, always-on-top window. It follows your cursor, glows softly while an agent works, turns amber when something needs you, throws confetti when a run finishes, and dozes when nothing is happening. See [Looks](#looks) for the Avatar Lab skins.

[Download releases](https://github.com/hector-mendoza/orbit/releases) · [Quick start](#quick-start) · [Cursor setup](#cursor-agent-support) · [Codex setup](#codex-cli-opt-in)

</div>

---

## Quick start

**macOS (prebuilt app)**

```bash
# 1. Download Orbit.dmg from Releases and drag Orbit to Applications
#    https://github.com/hector-mendoza/orbit/releases

# 2. Wire up Claude Code + Cursor hooks
curl -fsSL https://raw.githubusercontent.com/hector-mendoza/orbit/main/scripts/install.sh | bash

# 3. Restart Claude Code sessions, reload Cursor, launch Orbit
```

**From source (any OS)**

```bash
git clone https://github.com/hector-mendoza/orbit.git
cd orbit
npm install
npm run install-hooks
npm run dev
```

## Features

- **One pet, all sessions** — merges Claude Code, Cursor, and opt-in Codex CLI activity; shows whichever source updated most recently.
- **Six states** — `working`, `waiting`, `blocked`, `failed`, `done`, `idle` (auto-idle after 5 minutes with no update).
- **9 Avatar Lab skins** — Moony, Loaf, Boo, Ink, Jelly, Spark, Clover, Cubee, Cloudee — see [Looks](#looks).

- **Color studio** — tray → Look → Color studio recolors the current pet. Primary, secondary, and accent update live; Reset restores that skin's palette. Each skin keeps its own colors.
- **Click to open project** — opens `cwd` in Cursor, VS Code, or your configured editor.
- **Menu bar / tray only** — no dock icon, no window chrome; optional Open at Login.
- **Private** — reads local hook files only; no telemetry, no network calls for status.

## Looks

9 Avatar Lab skins — procedural SVG, pointer-follow. Spanish OS labels: Luni, Michi, Nube, Tinta, Gomi, Chispa, Trebol, Cubito, Nubi.

<div align="center">

![Orbit looks — Moony, Loaf, Boo, Ink, Jelly, Spark](docs/orbit-looks-bento.png)

</div>

| Name | Id | Notes |
| ---- | -- | ----- |
| Moony | `planet` | Blue sphere |
| Loaf | `cat` | Orange loaf / ears |
| Boo | `ghost` | Soft square ghost |
| Ink | `bloub` | Dark ink blot |
| Jelly | `gloop` | Pink gel |
| Spark | `spark` | Starburst |
| Clover | `clover` | Lavender clover |
| Cubee | `cubee` | Red rounded cube |
| Cloudee | `cloudee` | Soft grey cloud |


| State | Typical trigger | Pet behaviour |
| ----- | --------------- | ------------- |
| `working` | Prompt submitted, tools running | Working motion, soft blue chip glow, “working” label |
| `waiting` | Soft attention (Claude `Notification`) | Soft amber chip, waiting pose |
| `blocked` | Permission / approval gate | Warm orange chip, blocked pose |
| `failed` | Tool or API failure | Rose chip, failed pose |
| `done` | Agent turn finished cleanly | Happy pose, confetti, soft green glow |
| `idle` | No update for 5+ minutes | Sleepy face, quiet grey glow |

## Install

### macOS

1. Download **`Orbit.dmg`** from [Releases](https://github.com/hector-mendoza/orbit/releases).
2. Open the DMG and drag **Orbit** to Applications.
3. Run the hook installer (see [Quick start](#quick-start)).

> **Gatekeeper:** The app is unsigned. On first launch, use **System Settings → Privacy & Security → Open Anyway**, or:
>
> ```bash
> xattr -dr com.apple.quarantine /Applications/Orbit.app
> ```

### Windows

1. Download **`Orbit_*_x64-setup.exe`** or **`.msi`** from [Releases](https://github.com/hector-mendoza/orbit/releases).
2. Install, then register hooks in **Git Bash** or **WSL**:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/hector-mendoza/orbit/main/scripts/install.sh | bash
   ```
3. Restart Claude Code; reload Cursor.

### Linux

1. Download **`.AppImage`** or **`.deb`** from Releases.
2. Install or run the AppImage, then:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/hector-mendoza/orbit/main/scripts/install.sh | bash
   ```

### Build from source

Requires **Node 18+**, **Rust** (for Tauri), and platform [Tauri prerequisites](https://tauri.app/start/prerequisites/).

```bash
npm install
npm run install-hooks
npm run build          # release binary in src-tauri/target/release/bundle/
```

Prefer **`npm run dev`** while iterating; use the installed app (not `target/debug`) for **Open at Login**.

## How Orbit detects sessions

Orbit does not talk to Claude, Cursor, or Codex over the network. **Lifecycle hooks** run small scripts on your machine and write JSON status files under `~/.claude-orb/`.

### Pluggable sources

| Source | Config | Writer |
| ------ | ------ | ------ |
| **Claude Code** | `~/.claude/settings.json` hooks | `~/.claude-orb/update-status.sh` (`claude-code`) |
| **Cursor** | `~/.cursor/hooks.json` | same script (`cursor`) |
| **Codex CLI** (opt-in) | `~/.codex/hooks.json` | same script (`codex`) |
| *Custom* | add `~/.claude-orb/sources/<name>.json` | your hook script |

The app reads `~/.claude-orb/sources/*.json`, picks the **newest `timestamp`**, and shows that state. Legacy `status.json` is still read for compatibility. Writers always stamp wall-clock UTC; map session end events to `done` so an abandoned third source cannot leave a stale `working` that outranks quieter fresher writes. Records older than five minutes still fall back to **idle** in the UI.

### Claude Code

Hooks map Claude lifecycle events to Orbit states. The hook payload (stdin JSON) supplies `session_id`, `cwd`, and optional `transcript_path`.

- **Working** — `UserPromptSubmit`
- **Waiting** — `Notification` (soft attention)
- **Blocked** — `PermissionRequest`, `PermissionDenied`
- **Failed** — `PostToolUseFailure`, `StopFailure`
- **Done** — `Stop`

### Cursor agent support

[Cursor hooks](https://cursor.com/docs/hooks) (`~/.cursor/hooks.json`) are registered by `install.sh`:

- **Working** — `beforeSubmitPrompt`, `preToolUse`, `postToolUse`, `afterFileEdit`, tool completion hooks, etc.
- **Blocked** — `beforeShellExecution`, `beforeMCPExecution`, `beforeReadFile` (approval-style steps).
- **Failed** — `postToolUseFailure`
- **Done** — `stop`, `sessionEnd`.

**Limits:**

- Hook commands use **`bash`** — on Windows use Git Bash/WSL.
- **Cloud Agents** on remote VMs update status on *that* machine, not your desktop pet unless you run Orbit there too.
- Cursor must load hooks (reload window after install).

Re-register Cursor only:

```bash
python3 scripts/install-cursor-hooks.py
```

### Codex CLI (opt-in)

[Codex hooks](https://learn.chatgpt.com/docs/hooks) (`~/.codex/hooks.json`, or `$CODEX_HOME/hooks.json`) are **not** installed by default. Spike notes: Codex has the cleanest documented local lifecycle hooks among Codex / Aider / Gemini CLI (Aider has no lifecycle hooks; Gemini also has hooks but Codex was preferred).

Enable alongside Claude + Cursor:

```bash
bash scripts/install.sh --with-codex
# or: ORBIT_INSTALL_CODEX=1 bash scripts/install.sh
# or re-register Codex only:
python3 scripts/install-codex-hooks.py
```

Event map:

- **Working** — `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `SubagentStart`
- **Blocked** — `PermissionRequest`
- **Done** — `Stop`, `SessionEnd`, `Interrupt` (clears activity so a dead session does not keep `working`)

`SessionStart` is intentionally **not** wired — opening Codex must not mint a fresh `working` timestamp that steals the merge.

**Limits:**

- After install, open `/hooks` in Codex and **trust** the Orbit entries (non-managed hooks stay skipped until reviewed).
- On Windows, Codex uses `commandWindows` → `python …/orbit_status_writer.py` so Git Bash is optional for Codex; Claude/Cursor hooks still prefer bash.
- Hook commands must exit `0`; Orbit’s writer is fail-safe and writes atomically.

## Configuration

All settings live in `~/.claude-orb/config.json` (merged per key):

| Key | Default | Purpose |
| --- | ------- | ------- |
| `skin` | `planet` | Active creature skin (`planet`/`cat`/`ghost`/`bloub`/`gloop`/`spark`/`clover`/`cubee`/`cloudee`) |
| `compact` | `false` | Smaller window **and** Avatar Lab pet (~100px vs 168px) |
| `dock_edge` | `none` | Pin/tuck to a screen edge (`left`/`right`/`top`/`bottom`, or corners via drag) |
| `editor` | *(auto)* | App name/binary for click-to-open |
| `colors` | *(catalogue palette)* | Per-skin overrides, for example `{ "cat": { "primary": "#d45d8c" } }`. Omitted roles stay on the colours in `src/skins.js`. |
| `sounds` | `false` | Short Web Audio chime when status transitions to `done` or `waiting` (tray: **Play chime**) |
| `notify_on` | `[]` | OS notifications for listed states (`done` / `waiting`). Empty = off. Tray checkboxes request permission only when enabled. |

### Status file shape

```json
{
  "state": "working",
  "source": "cursor",
  "project": "orbit",
  "cwd": "/Users/you/Developer/orbit",
  "timestamp": "2026-11-22T20:15:00Z",
  "session_id": "conv-abc"
}
```

## Using the pet

| Action | Result |
| --- | --- |
| **Click** | Open project folder in editor |
| **Alt-click** | Poke (bounce) without opening the project |
| **Drag** | Move window |
| **Right-click** | Cycle skins |
| **Tray → Look → Color studio** | Recolor the current skin. Reset restores its palette. Click the pet or press Escape to close |
| **Tray** | Open project, Reveal in Finder/Explorer, Copy path, Poke; skins, Color studio, compact size, **Pin to edge**, login item, **Play chime**, **Notify on done/waiting**, quit |
| **Drag to edge** | Tuck against that edge (hover reveals; click undocks) |

## Troubleshooting

| Problem | What to try |
| ------- | ----------- |
| Pet stuck on **idle** | Run `install.sh` again; restart Claude Code / reload Cursor; check `~/.claude-orb/sources/` updates when you prompt. |
| **Claude** hooks missing | `npm run install-hooks`; confirm `~/.claude/settings.json` contains `# orbit-hook`. |
| **Cursor** hooks missing | `python3 scripts/install-cursor-hooks.py`; confirm `~/.cursor/hooks.json` contains `# orbit-cursor-hook`. |
| **Codex** hooks missing | `bash scripts/install.sh --with-codex` (or `python3 scripts/install-codex-hooks.py`); trust hooks via Codex `/hooks`; confirm `~/.codex/hooks.json` contains `# orbit-codex-hook`. |
| **Windows** hooks silent | Use Git Bash for Claude/Cursor; ensure `bash`/`python3` (or `python`) are on PATH. Codex can use `commandWindows` → python. |
| **Can't open** macOS app | Remove quarantine (`xattr` above) or build from source. |
| Wrong **editor** on click | Set `"editor": "Cursor"` or `"Visual Studio Code"` in `config.json`. |

Debug path shown in devtools: `read_status` returns the merged file path metadata in the Tauri app.

## Developing

```bash
npm run preview          # http://localhost:4317 — cycles states
# ?state=waiting&skin=cat  ·  /gallery.html for all skins
npm run gallery          # same server; open /gallery.html
npm run vendor:avatar    # rebuild src/vendor/avatar-web.js after bumping the package
npm run test:status      # status writer unit tests
npm run lint:rust        # fmt + clippy
```

Architecture and skin authoring: see [CONTRIBUTING.md](CONTRIBUTING.md). Characters are
Bible Strong Avatar Lab `.avatar.json` files under `src/characters/`.

## Contributing

PRs welcome — especially new skins (one file + tray registration). See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) © 2026 Hector Mendoza · [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

If Orbit saves you a trip to the terminal, you can [buy me a coffee](https://buymeacoffee.com/hectormendoza) — optional, no gates.