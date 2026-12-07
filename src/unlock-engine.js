/** Pure unlock ladder — no I/O. */

export const ALL_UNLOCK_IDS = ["hat_starter", "hat_2", "skin:dino", "skin:drone"];

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;

function isEarned(id, progress) {
  const sessions = progress.sessions_done ?? 0;
  const activeMs = progress.active_ms ?? 0;
  const skins = progress.skins_tried ?? [];

  switch (id) {
    case "hat_starter":
      return sessions >= 1;
    case "hat_2":
      return new Set(skins).size >= 3;
    case "skin:dino":
      return activeMs >= TWO_HOURS_MS || sessions >= 10;
    case "skin:drone":
      return activeMs >= FIVE_HOURS_MS || sessions >= 25;
    default:
      return false;
  }
}

/** All unlock ids earned by current counters. */
export function evaluate(progress) {
  return ALL_UNLOCK_IDS.filter((id) => isEarned(id, progress));
}

/** Earned ids not already present in `alreadyUnlocked` (order preserved). */
export function freshUnlocks(progress, alreadyUnlocked = []) {
  const owned = new Set(alreadyUnlocked);
  return evaluate(progress).filter((id) => !owned.has(id));
}