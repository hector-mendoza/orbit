#!/usr/bin/env python3
"""Write Orbit per-source status files from hook stdin payloads (Claude Code, Cursor, Codex, …)."""

from __future__ import annotations

import argparse
import datetime
import json
import os
import sys
import tempfile
from pathlib import Path
from typing import Any

# Same names as STATE_ORDER in src/config.js. check:states fails if one side drops a state.
VALID_STATES = frozenset(
    {"working", "waiting", "blocked", "failed", "done", "idle"}
)


def write_atomic(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(
        dir=path.parent, prefix=".tmp-", suffix=".json"
    )
    try:
        with os.fdopen(fd, "w") as fh:
            json.dump(data, fh)
            fh.write("\n")
        os.replace(tmp_name, path)
    except OSError:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass


def parse_payload(raw: str) -> dict:
    try:
        payload = json.loads(raw) if raw.strip() else {}
        return payload if isinstance(payload, dict) else {}
    except (ValueError, TypeError):
        return {}


def resolve_session_id(source: str, payload: dict) -> str:
    if source == "cursor":
        for key in ("conversation_id", "session_id", "generation_id"):
            val = payload.get(key)
            if val:
                return str(val)
    # Claude Code and Codex CLI both put session_id on the hook payload.
    for key in ("session_id", "conversation_id"):
        val = payload.get(key)
        if val:
            return str(val)
    return (
        os.environ.get("CLAUDE_SESSION_ID")
        or os.environ.get("CURSOR_CONVERSATION_ID")
        or os.environ.get("CODEX_SESSION_ID")
        or "unknown"
    )


def resolve_cwd(payload: dict) -> str:
    cwd = payload.get("cwd")
    if cwd:
        return str(cwd)
    roots = payload.get("workspace_roots")
    if isinstance(roots, list) and roots:
        return str(roots[0])
    return os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()


def build_record(state: str, source: str, payload: dict) -> dict[str, Any]:
    if state not in VALID_STATES:
        state = "working"

    session_id = resolve_session_id(source, payload)
    cwd = resolve_cwd(payload)
    project = os.path.basename(str(cwd).rstrip("/")) or str(cwd)

    return {
        "state": state,
        "source": source,
        "project": project,
        "cwd": str(cwd),
        "timestamp": datetime.datetime.now(datetime.timezone.utc).strftime(
            "%Y-%m-%dT%H:%M:%SZ"
        ),
        "session_id": session_id,
    }


def write_status(state: str, source: str, payload_raw: str, orb_dir: Path) -> None:
    payload = parse_payload(payload_raw)
    record = build_record(state, source, payload)
    source_path = orb_dir / "sources" / f"{source}.json"
    write_atomic(source_path, record)
    # Legacy path — still updated so older Orbit builds keep working.
    write_atomic(orb_dir / "status.json", record)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "state", help="working | waiting | blocked | failed | done | idle"
    )
    parser.add_argument(
        "source",
        nargs="?",
        default="claude-code",
        help="status source id (default: claude-code)",
    )
    parser.add_argument(
        "--orb-dir",
        default=os.environ.get("ORB_DIR", ""),
        help="override ~/.claude-orb",
    )
    args = parser.parse_args(argv)

    orb_dir = Path(
        args.orb_dir or os.path.join(os.path.expanduser("~"), ".claude-orb")
    )
    payload_raw = sys.stdin.read()
    try:
        write_status(args.state, args.source, payload_raw, orb_dir)
    except OSError:
        pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
