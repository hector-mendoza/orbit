/** Per-skin color overrides. The app stores them in config.json; preview uses localStorage. */

import { PALETTE_ROLES, normalizeHex } from "./palette.js";

const STORAGE_KEY = "orbit.colors";

/** Drop unknown skins' garbage and anything that is not a #rrggbb role. */
export function normalizeOverrides(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [skin, colors] of Object.entries(raw)) {
    if (typeof skin !== "string" || !colors || typeof colors !== "object" || Array.isArray(colors)) {
      continue;
    }
    const next = {};
    for (const role of PALETTE_ROLES) {
      const hex = normalizeHex(colors[role]);
      if (hex) next[role] = hex;
    }
    if (Object.keys(next).length) out[skin] = next;
  }
  return out;
}

function readLocal() {
  try {
    if (typeof localStorage === "undefined") return {};
    return normalizeOverrides(JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"));
  } catch {
    return {};
  }
}

function writeLocal(map) {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* Private mode still previews; the next launch just starts from the catalogue. */
  }
}

/**
 * @param {((cmd: string, args?: object) => Promise<unknown>) | null} invoke
 */
export async function loadColorOverrides(invoke) {
  if (!invoke) return readLocal();
  try {
    return normalizeOverrides(await invoke("get_colors"));
  } catch (err) {
    console.error("get_colors failed", err);
    return {};
  }
}

/**
 * Replace one skin's overrides. An empty map deletes that skin's entry so
 * Reset survives a restart as the catalogue palette.
 * @param {((cmd: string, args?: object) => Promise<unknown>) | null} invoke
 * @param {string} skin
 * @param {Record<string, string> | null | undefined} colors
 */
export async function saveSkinColors(invoke, skin, colors) {
  const next = {};
  if (colors && typeof colors === "object") {
    for (const role of PALETTE_ROLES) {
      const hex = normalizeHex(colors[role]);
      if (hex) next[role] = hex;
    }
  }
  if (!invoke) {
    const all = readLocal();
    if (Object.keys(next).length) all[skin] = next;
    else delete all[skin];
    writeLocal(all);
    return next;
  }
  await invoke("set_skin_colors", { skin, colors: next });
  return next;
}
