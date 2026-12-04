/* Shared constants for the orb window. */

export const GRID_W = 110;
export const GRID_H = 100;
export const SCALE = 2; // logical pixel -> CSS px (confetti canvas)

export const POLL_MS = 700;
export const IDLE_AFTER_MS = 5 * 60 * 1000;

export const VALID_STATES = new Set(["working", "waiting", "done", "idle"]);

/** Orbit status → candidate Avatar Lab states (first is the default for each status). */
export const AVATAR_STATE = {
  working: ["working", "coding", "computing"],
  waiting: ["waiting", "thinking", "listening"],
  done: ["happy", "celebrate"],
  idle: ["sleeping", "idle"],
};

/** Keep calmer states from moving continuously once they have settled. */
export const AVATAR_SETTLE_AFTER_MS = {
  working: 0,
  waiting: 2600,
  done: 0,
  idle: 4200,
};

// Glow stays muted: soft tint + low strength so the SVG character stays the focus.
export const STATES = {
  working: { glow: "#a7b4c8", strength: 0.22 },
  waiting: { glow: "#c9b89a", strength: 0.24 },
  done: { glow: "#a8b8ae", strength: 0.22 },
  idle: { glow: "#9a98a0", strength: 0.1 },
};

export const DEFAULT_SKIN = "planet";

/** SVG size passed to createAvatar (logical CSS px). Compact must remount smaller. */
export const AVATAR_SIZE = 168;
export const AVATAR_SIZE_COMPACT = 100;
