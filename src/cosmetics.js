/** Cosmetics: tint overlays + Blender-rendered hat sprites on the avatar host. */

export const TINT_PRESET_IDS = Object.freeze([
  "rose",
  "mint",
  "gold",
  "sky",
  "violet",
]);

/** Semi-transparent fills overlaid on the avatar — no CSS/SVG filter (WKWebView blackout). */
/** @type {Readonly<Record<string, string>>} */
const TINT_OVERLAY_FILL = Object.freeze({
  rose: "rgba(255, 118, 158, 0.38)",
  mint: "rgba(72, 210, 165, 0.34)",
  gold: "rgba(255, 198, 72, 0.36)",
  sky: "rgba(88, 170, 255, 0.34)",
  violet: "rgba(168, 132, 255, 0.36)",
});

const TINT_LAYER_CLASS = "orbit-cosmetic-tint";
const ACCESSORY_LAYER_CLASS = "orbit-cosmetic-accessory";

/**
 * Blender-exported transparent PNG sprites (see `npm run cosmetics:blender`).
 * GLB sources live under `assets/blender/glb/` for tooling / future WebGL.
 * @type {Readonly<Record<string, string>>}
 */
const ACCESSORY_SPRITE = Object.freeze({
  hat_starter: new URL("./cosmetics/hats/hat_starter.png", import.meta.url).href,
  hat_2: new URL("./cosmetics/hats/hat_2.png", import.meta.url).href,
});

/**
 * @param {string | null | undefined} accessoryId
 * @returns {boolean}
 */
export function isKnownAccessory(accessoryId) {
  if (accessoryId === null || accessoryId === undefined) return true;
  return typeof accessoryId === "string" && accessoryId in ACCESSORY_SPRITE;
}

/**
 * @param {HTMLElement | null | undefined} host
 * @param {{ tint?: string | null, accessory?: string | null }} cosmetics
 */
export function applyCosmetics(host, cosmetics = {}) {
  if (!host) return;

  const tint = cosmetics.tint ?? null;
  const accessory = cosmetics.accessory ?? null;

  for (const svg of host.querySelectorAll("svg")) {
    if (svg.closest(`.${ACCESSORY_LAYER_CLASS}`)) continue;
    if (svg.closest(`.${TINT_LAYER_CLASS}`)) continue;
    svg.style.removeProperty("filter");
    svg.style.removeProperty("transition");
  }

  host.querySelectorAll(`.${TINT_LAYER_CLASS}`).forEach((el) => el.remove());
  host.querySelectorAll(`.${ACCESSORY_LAYER_CLASS}`).forEach((el) => el.remove());

  const fill = tint ? TINT_OVERLAY_FILL[tint] : null;
  if (fill) {
    const layer = document.createElement("div");
    layer.className = TINT_LAYER_CLASS;
    layer.setAttribute("aria-hidden", "true");
    layer.setAttribute("data-tint", tint);
    layer.innerHTML = `<svg viewBox="0 0 100 100" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">
      <rect width="100" height="100" fill="${fill}" />
    </svg>`;
    host.appendChild(layer);
  }

  if (!accessory) return;

  const src = ACCESSORY_SPRITE[accessory];
  if (!src) {
    console.warn("orbit: missing accessory sprite", accessory);
    return;
  }

  const layer = document.createElement("div");
  layer.className = ACCESSORY_LAYER_CLASS;
  layer.setAttribute("aria-hidden", "true");
  layer.setAttribute("data-accessory", accessory);

  const img = document.createElement("img");
  img.src = src;
  img.alt = "";
  img.draggable = false;
  img.width = 256;
  img.height = 256;
  layer.appendChild(img);
  host.appendChild(layer);
}
