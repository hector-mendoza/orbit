/* Skin catalogue — each look is a Bible Strong Avatar Lab character file.
 *
 * palette groups that file's paints into primary / secondary / accent.
 * The first hex is the swatch anchor; the rest follow it when the owner
 * recolors the role. check:skins rejects a skin that leaves a paint out.
 */

export const SKIN_ORDER = ["planet", "cat", "ghost", "bloub", "gloop", "spark", "clover", "dino", "drone"];

/** Display names: English by default, Spanish when the OS/UI language is `es`. */
export const SKINS = {
  planet: {
    label: { en: "Moony", es: "Luni" },
    file: "characters/planet.avatar.json",
    gallery: { size: 200, hero: true },
    palette: {
      primary: ["#3f5f8f"],
      secondary: ["#2a4064"],
      accent: ["#f6f3ec"],
    },
  },
  cat: {
    label: { en: "Loaf", es: "Michi" },
    file: "characters/cat.avatar.json",
    gallery: { size: 150 },
    palette: {
      primary: ["#e08a5c", "#ebb088"],
      secondary: ["#c9724a"],
      accent: ["#f5d0c0", "#8a4e32", "#3a2418"],
    },
  },
  ghost: {
    label: { en: "Boo", es: "Nube" },
    file: "characters/ghost.avatar.json",
    gallery: { size: 150 },
    palette: {
      primary: ["#f4f0fa", "#efeaf6"],
      secondary: ["#d9cfe8"],
      accent: ["#9a90b0", "#3a3550"],
    },
  },
  bloub: {
    label: { en: "Ink", es: "Tinta" },
    file: "characters/bloub.avatar.json",
    gallery: { size: 140 },
    palette: {
      primary: ["#3a4558"],
      secondary: ["#4a566a"],
      accent: ["#b0bccd", "#f8f5ef"],
    },
  },
  gloop: {
    label: { en: "Jelly", es: "Gomi" },
    file: "characters/gloop.avatar.json",
    gallery: { size: 140 },
    palette: {
      primary: ["#f48aab", "#f7a8c0"],
      secondary: ["#e8789a"],
      accent: ["#c45a7a", "#4a2434"],
    },
  },
  spark: {
    label: { en: "Spark", es: "Chispa" },
    file: "characters/spark.avatar.json",
    gallery: { size: 150 },
    palette: {
      primary: ["#f5c15d"],
      secondary: ["#ffe6a8", "#ffd27a", "#fff3d0"],
      accent: ["#a86e28", "#4a3214"],
    },
  },
  clover: {
    label: { en: "Clover", es: "Trebol" },
    file: "characters/clover.avatar.json",
    gallery: { size: 150, wide: true },
    palette: {
      primary: ["#8b72cf"],
      secondary: ["#b69cf2"],
      accent: ["#4f3b86", "#1f1638"],
    },
  },
  dino: {
    label: { en: "Dino", es: "Dino" },
    file: "characters/dino.avatar.json",
    unlockId: "skin:dino",
    unlockHint: "~2h active or 10 sessions",
    gallery: { size: 150 },
    palette: {
      primary: ["#45a85a", "#3d8f52", "#4caf66", "#5ec478"],
      secondary: ["#1e5a30", "#2f7340"],
      accent: ["#1a3020"],
    },
  },
  drone: {
    label: { en: "Drone", es: "Dron" },
    file: "characters/drone.avatar.json",
    unlockId: "skin:drone",
    unlockHint: "5h active or 25 sessions",
    gallery: { size: 150 },
    palette: {
      primary: ["#7088a0", "#5a6a82", "#8a9ab0", "#6a7a90"],
      secondary: ["#3a4a5c", "#1a2430"],
      accent: ["#b8e8ff", "#7ec8f2"],
    },
  },
};

/** Resolve a skin's display name from the host language. */
export function skinLabel(skinOrId) {
  const skin = typeof skinOrId === "string" ? SKINS[skinOrId] : skinOrId;
  if (!skin) return "Orbit";
  const lang = (typeof navigator !== "undefined" && navigator.language) || "en";
  const isEs = String(lang).toLowerCase().startsWith("es");
  const labels = skin.label;
  if (typeof labels === "string") return labels;
  return (isEs ? labels.es : labels.en) || labels.en || "Orbit";
}
