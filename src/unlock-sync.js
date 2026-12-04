import { freshUnlocks } from "./unlock-engine.js";
import { loadCosmetics, mergeUnlocked, saveUnlocked } from "./cosmetics-config.js";

/**
 * Merge newly earned unlocks into config and record them in progress.seen_unlocks.
 * @returns {{ newlyGranted: string[], unlocked: string[] }}
 */
export async function applyUnlockLadder(progressStore, invoke) {
  const progress = await progressStore.load();
  const cosmetics = await loadCosmetics(invoke);
  const earned = freshUnlocks(progress, cosmetics.unlocked);
  if (!earned.length) {
    return { newlyGranted: [], unlocked: cosmetics.unlocked };
  }
  const { unlocked, added } = mergeUnlocked(cosmetics.unlocked, earned);
  if (added.length && invoke) {
    await saveUnlocked(invoke, unlocked);
    await progressStore.markSeenUnlocks(added);
  } else if (added.length && !invoke) {
    await progressStore.markSeenUnlocks(added);
  }
  return { newlyGranted: added, unlocked };
}