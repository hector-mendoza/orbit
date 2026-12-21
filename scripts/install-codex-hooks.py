#!/usr/bin/env python3
"""Register Orbit hooks in ~/.codex/hooks.json (Codex CLI lifecycle) — opt-in."""

from __future__ import annotations

import datetime
import json
import os
from pathlib import Path

MARKER = "# orbit-codex-hook"
ORB_DIR = Path.home() / ".claude-orb"
WRITER_SH = ORB_DIR / "update-status.sh"
WRITER_PY = ORB_DIR / "orbit_status_writer.py"

# Codex lifecycle → Orbit states. Skip SessionStart so opening Codex cannot
# stamp a fresh `working` that steals the freshest-timestamp merge.
# Stop / SessionEnd / Interrupt clear activity so an abandoned session leaves
# `done`, not a stale `working` that outranks quieter sources.
EVENTS = {
    "UserPromptSubmit": "working",
    "PreToolUse": "working",
    "PostToolUse": "working",
    "SubagentStart": "working",
    "PermissionRequest": "blocked",
    "Stop": "done",
    "SessionEnd": "done",
    "Interrupt": "done",
}


def codex_home() -> Path:
    raw = os.environ.get("CODEX_HOME", "").strip()
    if raw:
        return Path(raw).expanduser()
    return Path.home() / ".codex"


def command_has_marker(cmd: object) -> bool:
    return isinstance(cmd, str) and MARKER in cmd


def is_orbit_group(entry: dict) -> bool:
    """True when a matcher group (or bare handler) is one we previously installed."""
    if not isinstance(entry, dict):
        return False
    if any(
        command_has_marker(entry.get(key))
        for key in ("command", "commandWindows", "command_windows")
    ):
        return True
    hooks = entry.get("hooks")
    if not isinstance(hooks, list):
        return False
    return any(
        isinstance(h, dict)
        and any(
            command_has_marker(h.get(key))
            for key in ("command", "commandWindows", "command_windows")
        )
        for h in hooks
    )


# SessionEnd and Interrupt default to 1s and Codex clamps anything above 3s,
# warning on every session start. Other events can keep a short 5s budget.
SHORT_TIMEOUT_EVENTS = frozenset({"SessionEnd", "Interrupt"})


def orbit_handler(event: str, state: str) -> dict:
    # timeout is seconds in Codex (Claude/Cursor use ms). Keep short so hooks
    # never stall the agent loop; writer always exits 0.
    timeout = 3 if event in SHORT_TIMEOUT_EVENTS else 5
    return {
        "type": "command",
        "command": f'bash "{WRITER_SH}" {state} codex {MARKER}',
        # Native Windows Codex can run without Git Bash when python is on PATH.
        "commandWindows": f'python "{WRITER_PY}" {state} codex {MARKER}',
        "timeout": timeout,
    }


def main() -> None:
    home = codex_home()
    hooks_path = home / "hooks.json"
    home.mkdir(parents=True, exist_ok=True)

    if hooks_path.is_file():
        with hooks_path.open() as fh:
            try:
                cfg = json.load(fh)
            except (json.JSONDecodeError, OSError):
                cfg = {}
        ts = datetime.datetime.now().strftime("%Y%m%d%H%M%S")
        backup_path = hooks_path.parent / f"{hooks_path.name}.orbit-backup.{ts}"
        backup_path.write_text(json.dumps(cfg, indent=2) + "\n")
        print(f"backed up hooks to {backup_path}")
    else:
        cfg = {"hooks": {}}

    if not isinstance(cfg, dict):
        cfg = {"hooks": {}}
    hooks = cfg.setdefault("hooks", {})
    if not isinstance(hooks, dict):
        hooks = {}
        cfg["hooks"] = hooks

    for event, state in EVENTS.items():
        groups = hooks.setdefault(event, [])
        if not isinstance(groups, list):
            print(f"  ! {event} is not a list, skipping")
            continue
        groups[:] = [g for g in groups if not is_orbit_group(g)]
        groups.append({"hooks": [orbit_handler(event, state)]})
        print(f"  registered {event} -> {state}")

    with hooks_path.open("w") as fh:
        json.dump(cfg, fh, indent=2)
        fh.write("\n")
    print(f"updated {hooks_path}")
    print(
        "Trust the new Orbit hooks in Codex (/hooks) before they run — "
        "non-managed hooks stay skipped until reviewed."
    )


if __name__ == "__main__":
    main()
