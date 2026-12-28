/* Shared constants for the orb window. */

export const GRID_W = 110;
export const GRID_H = 100;
export const SCALE = 2; // logical pixel -> CSS px (confetti canvas)

export const POLL_MS = 700;
export const IDLE_AFTER_MS = 5 * 60 * 1000;

/**
 * Canonical status order. The preview cycle walks this. Python's VALID_STATES
 * must name the same states (`npm run check:states`).
 */
export const STATE_ORDER = [
  "working",
  "waiting",
  "blocked",
  "failed",
  "done",
  "idle",
];

export const VALID_STATES = new Set(STATE_ORDER);

/**
 * Canonical agent source ids the glyph flash and preview cycle walk.
 * Rust `normalize_source_id` folds `claude` onto `claude-code`; the UI reads
 * `status.source` and must not keep a second copy of this list.
 */
export const AGENT_SOURCES = ["claude-code", "cursor", "codex"];

/** One-glyph HUD flash when the merge flips between agent sources. Keys must cover AGENT_SOURCES. */
export const SOURCE_GLYPH = {
  "claude-code": "C",
  cursor: "⌘",
  codex: "X",
};

/** Statuses that keep the HUD chip visible (glow via chip only). Subset of STATE_ORDER. */
export const CHIP_STATES = new Set(["working", "waiting", "blocked", "failed"]);

/** Statuses eligible for tray chime + OS notify (`notify_on` prefs). Rust NOTIFY_STATES must match. */
export const NOTIFY_STATES = ["done", "waiting"];

/**
 * Orbit status → candidate Avatar Lab states (first is the default for each status).
 * Idle / long-working lists include unused catalogue poses for in-status variety;
 * Orbit status semantics stay unchanged. `setState` returns false for unknown names —
 * orb.js walks the list as a fallback.
 */
export const AVATAR_STATE = {
  working: ["working", "coding", "computing", "searching"],
  waiting: ["waiting", "thinking", "listening"],
  blocked: ["blocked", "confused", "waiting"],
  failed: ["failed", "confused"],
  done: ["happy", "celebrate"],
  idle: ["sleeping", "idle", "drowsy", "curious", "humming"],
};

/** Keep calmer states from moving continuously once they have settled. */
export const AVATAR_SETTLE_AFTER_MS = {
  working: 0,
  waiting: 2600,
  blocked: 0,
  failed: 1800,
  done: 0,
  idle: 4200,
};

/**
 * While Orbit status stays put, rotate Lab poses on this interval (ms).
 * 0 = only advance when the Orbit status itself changes. Variety is skipped under
 * prefers-reduced-motion. Intervals should exceed settle times so calm poses land.
 */
export const AVATAR_VARIETY_MS = {
  working: 12000,
  waiting: 0,
  blocked: 0,
  failed: 0,
  done: 0,
  idle: 8000,
};

/** Working must last this long before `searching` joins the rotation pool. */
export const AVATAR_LONG_WORKING_MS = 16000;

/** Chance of poke("spin") on a status transition (done already spins via celebrate). */
export const AVATAR_SPIN_CHANCE = 0.1;

// Glow stays muted: soft tint + low strength so the SVG character stays the focus.
// waiting / blocked / failed differ on the chip via --glow-color (no CSS filter).
export const STATES = {
  working: { glow: "#9ec7ff", strength: 0.34 },
  waiting: { glow: "#c9b89a", strength: 0.22 },
  blocked: { glow: "#e0a060", strength: 0.32 },
  failed: { glow: "#c97a7a", strength: 0.3 },
  done: { glow: "#a8b8ae", strength: 0.2 },
  idle: { glow: "#9a98a0", strength: 0.1 },
};

export const DEFAULT_SKIN = "planet";

/** SVG size passed to createAvatar (logical CSS px). Compact must remount smaller. */
export const AVATAR_SIZE = 168;
export const AVATAR_SIZE_COMPACT = 100;
