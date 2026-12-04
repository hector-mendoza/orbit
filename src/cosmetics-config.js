/** Config cosmetics fields in ~/.claude-orb/config.json (tint, accessory, unlocked). */

export const DEFAULT_COSMETICS = Object.freeze({
  tint: null,
  accessory: null,
  unlocked: [],
});

export function normalizeUnlocked(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (typeof item !== "string" || !item || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

export function normalizeCosmetics(raw) {
  if (!raw || typeof raw !== "object") {
    return { tint: null, accessory: null, unlocked: [] };
  }
  const tint =
    raw.tint === null || raw.tint === undefined
      ? null
      : typeof raw.tint === "string"
        ? raw.tint
        : null;
  const accessory =
    raw.accessory === null || raw.accessory === undefined
      ? null
      : typeof raw.accessory === "string"
        ? raw.accessory
        : null;
  return {
    tint,
    accessory,
    unlocked: normalizeUnlocked(raw.unlocked),
  };
}

export function mergeUnlocked(existing, earnedIds) {
  const base = normalizeUnlocked(existing);
  const set = new Set(base);
  const added = [];
  for (const id of earnedIds) {
    if (typeof id !== "string" || !id || set.has(id)) continue;
    set.add(id);
    added.push(id);
  }
  return { unlocked: [...base, ...added], added };
}

/** Browser preview: mirrors config.unlocked when Tauri invoke is absent. */
let previewUnlocked = [];

/**
 * @param {((cmd: string, args?: object) => Promise<unknown>) | null} invoke
 */
export async function loadCosmetics(invoke) {
  if (!invoke) {
    return {
      tint: previewTint,
      accessory: previewAccessory,
      unlocked: normalizeUnlocked(previewUnlocked),
    };
  }
  const [tint, accessory, unlocked] = await Promise.all([
    invoke("get_tint"),
    invoke("get_accessory"),
    invoke("get_unlocked"),
  ]);
  return normalizeCosmetics({ tint, accessory, unlocked });
}

export async function saveUnlocked(invoke, unlocked) {
  const ids = normalizeUnlocked(unlocked);
  if (!invoke) {
    previewUnlocked = ids;
    return;
  }
  await invoke("set_unlocked", { ids });
}

/** @type {string | null} */
let previewTint = null;
/** @type {string | null} */
let previewAccessory = null;

export async function saveTint(invoke, tint) {
  const normalized =
    tint === null || tint === undefined || tint === ""
      ? null
      : typeof tint === "string"
        ? tint
        : null;
  if (!invoke) {
    previewTint = normalized;
    return;
  }
  await invoke("set_tint", { tint: normalized });
}

export async function saveAccessory(invoke, accessory) {
  const normalized =
    accessory === null || accessory === undefined || accessory === ""
      ? null
      : typeof accessory === "string"
        ? accessory
        : null;
  if (!invoke) {
    previewAccessory = normalized;
    return;
  }
  await invoke("set_accessory", { accessory: normalized });
}