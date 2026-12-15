#!/usr/bin/env python3
"""Tests for orbit_status_writer — run with: python3 scripts/test_orbit_status_writer.py"""

import json
import tempfile
import unittest
from pathlib import Path

# Allow importing from scripts/
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))

import orbit_status_writer as osw  # noqa: E402


class OrbitStatusWriterTests(unittest.TestCase):
    def test_claude_payload(self) -> None:
        payload = {
            "session_id": "abc",
            "cwd": "/home/dev/myapp",
            "transcript_path": None,
        }
        rec = osw.build_record("working", "claude-code", payload)
        self.assertEqual(rec["state"], "working")
        self.assertEqual(rec["source"], "claude-code")
        self.assertEqual(rec["session_id"], "abc")
        self.assertEqual(rec["project"], "myapp")
        self.assertEqual(rec["cwd"], "/home/dev/myapp")
        self.assertNotIn("tokens", rec)
        self.assertNotIn("tokens_total", rec)

    def test_cursor_payload(self) -> None:
        payload = {
            "conversation_id": "conv-1",
            "workspace_roots": ["/workspace/orbit"],
            "hook_event_name": "beforeSubmitPrompt",
            "transcript_path": None,
        }
        rec = osw.build_record("working", "cursor", payload)
        self.assertEqual(rec["source"], "cursor")
        self.assertEqual(rec["session_id"], "conv-1")
        self.assertEqual(rec["project"], "orbit")

    def test_writes_per_source_file(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            orb = Path(tmp)
            osw.write_status("done", "cursor", "{}", orb)
            src = orb / "sources" / "cursor.json"
            legacy = orb / "status.json"
            self.assertTrue(src.is_file())
            self.assertTrue(legacy.is_file())
            data = json.loads(src.read_text())
            self.assertEqual(data["state"], "done")

    def test_invalid_state_coerced_to_working(self) -> None:
        payload = {"session_id": "s1", "cwd": "/tmp/demo"}
        rec = osw.build_record("unknown-state", "claude-code", payload)
        self.assertEqual(rec["state"], "working")
        self.assertEqual(rec["session_id"], "s1")
        self.assertEqual(rec["project"], "demo")

    def test_blocked_and_failed_are_valid(self) -> None:
        payload = {"session_id": "s2", "cwd": "/tmp/demo"}
        blocked = osw.build_record("blocked", "claude-code", payload)
        failed = osw.build_record("failed", "cursor", payload)
        self.assertEqual(blocked["state"], "blocked")
        self.assertEqual(failed["state"], "failed")
        self.assertIn("blocked", osw.VALID_STATES)
        self.assertIn("failed", osw.VALID_STATES)

    def test_writes_blocked_and_failed_sources(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            orb = Path(tmp)
            osw.write_status("blocked", "claude-code", "{}", orb)
            osw.write_status(
                "failed",
                "cursor",
                '{"conversation_id":"c1","workspace_roots":["/w/orbit"]}',
                orb,
            )
            blocked = json.loads((orb / "sources" / "claude-code.json").read_text())
            failed = json.loads((orb / "sources" / "cursor.json").read_text())
            self.assertEqual(blocked["state"], "blocked")
            self.assertEqual(failed["state"], "failed")
            self.assertEqual(failed["session_id"], "c1")
            # Freshest write wins on legacy status.json
            legacy = json.loads((orb / "status.json").read_text())
            self.assertEqual(legacy["state"], "failed")

    def test_codex_payload(self) -> None:
        payload = {
            "session_id": "codex-sess-9",
            "cwd": "/home/dev/widgets",
            "hook_event_name": "UserPromptSubmit",
            "transcript_path": None,
            "model": "gpt-5",
        }
        rec = osw.build_record("working", "codex", payload)
        self.assertEqual(rec["source"], "codex")
        self.assertEqual(rec["session_id"], "codex-sess-9")
        self.assertEqual(rec["project"], "widgets")
        self.assertEqual(rec["cwd"], "/home/dev/widgets")
        self.assertTrue(rec["timestamp"].endswith("Z"))

    def test_writes_codex_source_file(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            orb = Path(tmp)
            osw.write_status(
                "done",
                "codex",
                '{"session_id":"cx1","cwd":"/tmp/demo"}',
                orb,
            )
            src = orb / "sources" / "codex.json"
            self.assertTrue(src.is_file())
            data = json.loads(src.read_text())
            self.assertEqual(data["state"], "done")
            self.assertEqual(data["source"], "codex")
            self.assertEqual(data["session_id"], "cx1")

    def test_stale_codex_cannot_outrank_fresher_source(self) -> None:
        """Freshest-timestamp merge: an older sources/codex.json must lose."""
        with tempfile.TemporaryDirectory() as tmp:
            orb = Path(tmp)
            sources = orb / "sources"
            sources.mkdir(parents=True)
            stale = {
                "state": "working",
                "source": "codex",
                "project": "old",
                "cwd": "/tmp/old",
                "timestamp": "2026-01-01T00:00:00Z",
                "session_id": "stale",
            }
            fresh = {
                "state": "waiting",
                "source": "cursor",
                "project": "orbit",
                "cwd": "/tmp/orbit",
                "timestamp": "2026-06-01T12:00:00Z",
                "session_id": "fresh",
            }
            osw.write_atomic(sources / "codex.json", stale)
            osw.write_atomic(sources / "cursor.json", fresh)

            def ts_key(path: Path) -> str:
                return json.loads(path.read_text()).get("timestamp") or ""

            # Same lexicographic rule Rust merge uses for …T…Z stamps.
            self.assertLess(ts_key(sources / "codex.json"), ts_key(sources / "cursor.json"))
            winner = max(
                (sources / "codex.json", sources / "cursor.json"),
                key=ts_key,
            )
            self.assertEqual(json.loads(winner.read_text())["source"], "cursor")


if __name__ == "__main__":
    unittest.main()
