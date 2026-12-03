/* Shared constants for the orb window. */

export const GRID_W = 88;
export const GRID_H = 64;
export const SCALE = 2; // logical pixel -> CSS px (confetti canvas)

export const POLL_MS = 700;
export const IDLE_AFTER_MS = 5 * 60 * 1000;

export const VALID_STATES = new Set(["working", "waiting", "done", "idle"]);

/** Orbit status → Bible Strong Avatar Lab catalogue state. */
export const AVATAR_STATE = {
  working: "working",
  waiting: "waiting",
  done: "happy",
  idle: "sleeping",
};

export const STATES = {
  working: { glow: "#7aa2f7", strength: 0.45 },
  waiting: { glow: "#f0a63c", strength: 0.9 },
  done: { glow: "#5ed69a", strength: 0.85 },
  idle: { glow: "#8b8b96", strength: 0.2 },
};

// ------------------------------------------------------------------- growth
//
// The creature grows with tokens spent. Growth is logarithmic: linear scaling would
// leave it microscopic for a whole day and then peg at maximum forever after.
//
// "total"   — lifetime tokens across every session (a pet that grows as you use it)
// "session" — resets each session, so it grows as the current session gets expensive
export const GROWTH_SOURCE = "total";

export const GROWTH_RANGE = {
  total: { min: 50_000, max: 100_000_000 },
  session: { min: 10_000, max: 2_000_000 },
};

export const SIZE_MIN = 0.34;

/** tokens -> 0..1 */
export function growthFromTokens(tokens) {
  const { min, max } = GROWTH_RANGE[GROWTH_SOURCE] ?? GROWTH_RANGE.total;
  if (!tokens || tokens <= min) return 0;
  const t = Math.log(tokens / min) / Math.log(max / min);
  return Math.max(0, Math.min(1, t));
}

/** 0..1 -> body scale multiplier */
export function scaleFromGrowth(g) {
  return SIZE_MIN + (1 - SIZE_MIN) * g;
}

/** 1234567 -> "1.2M", for the readout. */
export function formatTokens(n) {
  if (!n) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n < 10_000_000 ? 1 : 0)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n < 10_000 ? 1 : 0)}k`;
  return String(n);
}

export const DEFAULT_SKIN = "planet";

/** Base SVG size passed to createAvatar; CSS growth scales the host around it. */
export const AVATAR_SIZE = 112;
