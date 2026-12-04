/** DOM/SVG cosmetics: tint presets + accessory overlay on the avatar host. */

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

/** @type {Readonly<Record<string, string>>} */
const ACCESSORY_SVG = Object.freeze({
  hat_starter: `<svg viewBox="0 0 64 40" width="100%" height="100%" aria-hidden="true">
    <path d="M8 36 L32 4 L56 36 Z" fill="#f4c542" stroke="#c9922a" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="32" cy="4" r="5" fill="#ff7eb9" stroke="#e2558f" stroke-width="1.5"/>
    <ellipse cx="32" cy="36" rx="28" ry="6" fill="#f4c542" stroke="#c9922a" stroke-width="2"/>
  </svg>`,
  hat_2: `<svg viewBox="0 0 64 36" width="100%" height="100%" aria-hidden="true">
    <rect x="10" y="14" width="44" height="18" rx="4" fill="#5b7cfa" stroke="#3249a8" stroke-width="2"/>
    <path d="M14 14 Q32 -2 50 14" fill="#5b7cfa" stroke="#3249a8" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="48" cy="22" r="3" fill="#ffd166"/>
  </svg>`,
});

/**
 * @param {string | null | undefined} accessoryId
 * @returns {boolean}
 */
export function isKnownAccessory(accessoryId) {
  if (accessoryId === null || accessoryId === undefined) return true;
  return typeof accessoryId === "string" && accessoryId in ACCESSORY_SVG;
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

  const markup = ACCESSORY_SVG[accessory];
  if (!markup) return;

  const layer = document.createElement("div");
  layer.className = ACCESSORY_LAYER_CLASS;
  layer.setAttribute("aria-hidden", "true");
  layer.setAttribute("data-accessory", accessory);
  layer.innerHTML = markup;
  host.appendChild(layer);
}