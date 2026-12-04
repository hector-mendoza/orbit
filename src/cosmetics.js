/** DOM/SVG cosmetics: tint presets + accessory overlay on the avatar host. */

export const TINT_PRESET_IDS = Object.freeze([
  "rose",
  "mint",
  "gold",
  "sky",
  "violet",
]);

/** @type {Readonly<Record<string, string>>} */
const TINT_FILTERS = Object.freeze({
  rose: "hue-rotate(328deg) saturate(1.14) brightness(1.02)",
  mint: "hue-rotate(95deg) saturate(1.1) brightness(1.03)",
  gold: "hue-rotate(28deg) saturate(1.22) brightness(1.04)",
  sky: "hue-rotate(198deg) saturate(1.12) brightness(1.02)",
  violet: "hue-rotate(268deg) saturate(1.15) brightness(1.02)",
});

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
 * @param {string | null | undefined} tintId
 * @returns {string}
 */
export function tintFilterFor(tintId) {
  if (!tintId) return "";
  return TINT_FILTERS[tintId] ?? "";
}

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
  const filter = tintFilterFor(tint);

  for (const svg of host.querySelectorAll("svg")) {
    if (svg.closest(`.${ACCESSORY_LAYER_CLASS}`)) continue;
    svg.style.filter = filter;
    svg.style.transition = "filter 300ms ease-out";
  }

  host.querySelectorAll(`.${ACCESSORY_LAYER_CLASS}`).forEach((el) => el.remove());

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