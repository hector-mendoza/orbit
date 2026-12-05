/* Skin catalogue — each look is a Bible Strong Avatar Lab character file. */

export const SKIN_ORDER = ["planet", "cat", "ghost", "bloub", "gloop", "spark", "clover"];

/** Display names: English by default, Spanish when the OS/UI language is `es`. */
export const SKINS = {
  planet: {
    label: { en: "Moony", es: "Luni" },
    file: "characters/planet.avatar.json",
    gallery: { size: 200, hero: true },
  },
  cat: {
    label: { en: "Loaf", es: "Michi" },
    file: "characters/cat.avatar.json",
    gallery: { size: 150 },
  },
  ghost: {
    label: { en: "Boo", es: "Nube" },
    file: "characters/ghost.avatar.json",
    gallery: { size: 150 },
  },
  bloub: {
    label: { en: "Ink", es: "Tinta" },
    file: "characters/bloub.avatar.json",
    gallery: { size: 140 },
  },
  gloop: {
    label: { en: "Jelly", es: "Gomi" },
    file: "characters/gloop.avatar.json",
    gallery: { size: 140 },
  },
  spark: {
    label: { en: "Spark", es: "Chispa" },
    file: "characters/spark.avatar.json",
    gallery: { size: 150 },
  },
  clover: {
    label: { en: "Clover", es: "Trebol" },
    file: "characters/clover.avatar.json",
    gallery: { size: 150, wide: true },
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
