/**
 * Recolorable paints for every skin.
 *
 * The catalogue lists each character hex under primary, secondary, or accent.
 * The first hex in a role is the anchor the studio swatch shows. The other
 * hexes in that role follow it by the same hue/saturation/lightness delta,
 * so a group (ears and paws, a ray gradient) does not flatten to one color.
 * Nodes with no color of their own are not listed: they inherit colors.body,
 * which is always part of primary.
 */

export const PALETTE_ROLES = ["primary", "secondary", "accent"];

export const PALETTE_ROLE_LABEL = {
  primary: "Primary",
  secondary: "Secondary",
  accent: "Accent",
};

/** @returns {string | null} lowercase #rrggbb, or null when it is not a color we can store. */
export function normalizeHex(value) {
  if (typeof value !== "string") return null;
  const text = value.trim().toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(text)) return null;
  return text;
}

function hexToRgb(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r, g, b) {
  const channel = (n) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, "0");
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

/** HSL channels are 0–1. Gray has h = 0; a hue delta still comes from the anchor. */
function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: h / 6, s, l };
}

function hslToRgb(h, s, l) {
  if (s === 0) {
    const v = l * 255;
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t) => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  return [channel(h + 1 / 3) * 255, channel(h) * 255, channel(h - 1 / 3) * 255];
}

function clamp01(n) {
  return Math.min(1, Math.max(0, n));
}

/**
 * Move `paint` by the HSL delta from `anchor` to `chosen`.
 * The anchor itself becomes `chosen` with no round-trip, so the swatch
 * matches the color the owner picked.
 */
export function shiftHex(paint, anchor, chosen) {
  const source = normalizeHex(paint);
  const from = normalizeHex(anchor);
  const to = normalizeHex(chosen);
  if (!source || !from || !to) return typeof paint === "string" ? paint : "";
  if (source === from || from === to) return source === from ? to : source;
  const a = rgbToHsl(...hexToRgb(from));
  const b = rgbToHsl(...hexToRgb(to));
  const p = rgbToHsl(...hexToRgb(source));
  const h = (p.h + (b.h - a.h) + 1) % 1;
  const s = clamp01(p.s + (b.s - a.s));
  const l = clamp01(p.l + (b.l - a.l));
  return rgbToHex(...hslToRgb(h, s, l));
}

function rolePaints(palette, role) {
  const raw = palette?.[role];
  if (!Array.isArray(raw)) return [];
  const paints = [];
  for (const value of raw) {
    const hex = normalizeHex(value);
    if (hex && !paints.includes(hex)) paints.push(hex);
  }
  return paints;
}

/** Swatch color: the owner's override, or the role's anchor. */
export function swatchHex(palette, overrides, role) {
  const anchor = rolePaints(palette, role)[0] ?? null;
  return normalizeHex(overrides?.[role]) ?? anchor;
}

/** Hexes the studio is allowed to recolor: body, eyes, outline, and node fills. */
export function collectPaintHexes(character) {
  const found = new Set();
  const add = (value) => {
    const hex = normalizeHex(value);
    if (hex) found.add(hex);
  };
  const colors = character?.colors;
  if (colors && typeof colors === "object") {
    for (const value of Object.values(colors)) add(value);
  }
  add(character?.style?.outline?.color);
  const nodes = character?.body?.nodes;
  if (Array.isArray(nodes)) {
    for (const node of nodes) add(node?.color);
  }
  return found;
}

function recolorKnownPaints(character, map) {
  if (character.colors && typeof character.colors === "object") {
    for (const [key, value] of Object.entries(character.colors)) {
      const hex = normalizeHex(value);
      if (hex && map.has(hex)) character.colors[key] = map.get(hex);
    }
  }
  const outline = character.style?.outline;
  if (outline && typeof outline === "object") {
    const hex = normalizeHex(outline.color);
    if (hex && map.has(hex)) outline.color = map.get(hex);
  }
  const nodes = character.body?.nodes;
  if (Array.isArray(nodes)) {
    for (const node of nodes) {
      if (!node || typeof node !== "object") continue;
      const hex = normalizeHex(node.color);
      if (hex && map.has(hex)) node.color = map.get(hex);
    }
  }
}

/**
 * Return a copy of the character with the skin's palette applied.
 * Missing or invalid overrides leave that role on the authored paints.
 * @param {object} character
 * @param {Record<string, string[]> | undefined} palette
 * @param {Record<string, string> | undefined} overrides
 */
export function applyPalette(character, palette, overrides) {
  const next = structuredClone(character);
  const map = new Map();
  for (const role of PALETTE_ROLES) {
    const paints = rolePaints(palette, role);
    if (!paints.length) continue;
    const anchor = paints[0];
    const chosen = normalizeHex(overrides?.[role]) ?? anchor;
    if (chosen === anchor) continue;
    for (const paint of paints) map.set(paint, shiftHex(paint, anchor, chosen));
  }
  if (map.size) recolorKnownPaints(next, map);
  return next;
}

/**
 * Problems that should block a skin from shipping. Empty means the palette
 * can recolor every paint on the character.
 * @returns {string[]}
 */
export function paletteProblems(skinId, palette, character) {
  const errors = [];
  const where = `SKINS.${skinId}.palette`;
  if (!palette || typeof palette !== "object" || Array.isArray(palette)) {
    errors.push(
      `${where} is missing in src/skins.js. Add primary, secondary, and accent, each an array of #rrggbb paints copied from src/characters/${skinId}.avatar.json. primary must include colors.body.`,
    );
    return errors;
  }

  const found = collectPaintHexes(character);
  /** @type {Map<string, string>} */
  const assigned = new Map();

  for (const role of PALETTE_ROLES) {
    const raw = palette[role];
    if (!Array.isArray(raw) || raw.length === 0) {
      errors.push(
        `${where}.${role} must be a non-empty array of #rrggbb colors from the character file.`,
      );
      continue;
    }
    for (const value of raw) {
      const hex = normalizeHex(value);
      if (!hex) {
        errors.push(
          `${where}.${role} has ${JSON.stringify(value)}, which is not a #rrggbb color.`,
        );
        continue;
      }
      if (!found.has(hex)) {
        errors.push(
          `${where}.${role} lists ${hex}, but src/characters/${skinId}.avatar.json does not use that color on colors.body, colors.eyes, style.outline.color, or a node color.`,
        );
      }
      const prior = assigned.get(hex);
      if (prior) {
        errors.push(
          `${skinId} lists ${hex} under palette.${prior} and palette.${role}. Each paint belongs to one role so the studio can recolor it independently.`,
        );
      } else {
        assigned.set(hex, role);
      }
    }
  }

  for (const key of Object.keys(palette)) {
    if (!PALETTE_ROLES.includes(key)) {
      errors.push(
        `${where}.${key} is not a Color studio role. Use only primary, secondary, and accent.`,
      );
    }
  }

  const body = normalizeHex(character?.colors?.body);
  if (!body) {
    errors.push(
      `src/characters/${skinId}.avatar.json is missing colors.body. primary recolors that fill, so the character needs it.`,
    );
  } else if (assigned.get(body) !== "primary") {
    errors.push(
      `${where}.primary must include colors.body (${body}). Primary is the main fill.`,
    );
  }

  for (const hex of found) {
    if (!assigned.has(hex)) {
      errors.push(
        `src/characters/${skinId}.avatar.json uses ${hex}, which is not in ${where}. Add it to primary, secondary, or accent so a new skin cannot ship a paint the studio cannot recolor.`,
      );
    }
  }

  return errors;
}
