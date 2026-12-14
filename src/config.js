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

/** Statuses that keep the HUD chip visible (glow via chip only). Subset of STATE_ORDER. */
export const CHIP_STATES = new Set(["working", "waiting", "blocked", "failed"]);

/** Orbit status → candidate Avatar Lab states (first is the default for each status). */
export const AVATAR_STATE = {
  working: ["working", "coding", "computing"],
  waiting: ["waiting", "thinking", "listening"],
  blocked: ["blocked", "confused", "waiting"],
  failed: ["failed", "confused"],
  done: ["happy", "celebrate"],
  idle: ["sleeping", "idle"],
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
