import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  applyPalette,
  collectPaintHexes,
  normalizeHex,
  paletteProblems,
  shiftHex,
  swatchHex,
} from "../src/palette.js";
import { normalizeOverrides } from "../src/color-store.js";
import { SKINS } from "../src/skins.js";

function loadCharacter(file) {
  return JSON.parse(readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8"));
}

function lightness(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test("normalizeHex accepts only #rrggbb", () => {
  assert.equal(normalizeHex("#AbC"), null);
  assert.equal(normalizeHex("ff00aa"), null);
  assert.equal(normalizeHex("#ff00zz"), null);
  assert.equal(normalizeHex("  #FF00AA"), "#ff00aa");
});

test("every shipped skin palette covers its paints exactly once", () => {
  for (const [id, skin] of Object.entries(SKINS)) {
    const character = loadCharacter(skin.file);
    assert.deepEqual(paletteProblems(id, skin.palette, character), [], id);
    assert.ok(collectPaintHexes(character).size >= 3, `${id} needs three recolorable paints`);
  }
});

test("a skin with no palette, a shared paint, or an orphan hex is rejected", () => {
  const character = {
    colors: { body: "#112233", eyes: "#445566" },
    style: { outline: { color: "#778899" } },
    body: { nodes: [{ color: "#aabbcc" }] },
  };
  assert.match(paletteProblems("demo", undefined, character)[0], /palette is missing/);

  const shared = {
    primary: ["#112233"],
    secondary: ["#112233"],
    accent: ["#778899", "#445566", "#aabbcc"],
  };
  assert.match(paletteProblems("demo", shared, character).join("\n"), /one role/);

  const orphan = {
    primary: ["#112233"],
    secondary: ["#778899"],
    accent: ["#445566"],
  };
  assert.match(paletteProblems("demo", orphan, character).join("\n"), /#aabbcc/);

  const bodyInAccent = {
    primary: ["#778899"],
    secondary: ["#445566"],
    accent: ["#112233", "#aabbcc"],
  };
  assert.match(paletteProblems("demo", bodyInAccent, character).join("\n"), /colors\.body/);
});

test("shifting a role keeps the anchor exact and the rest relatively lighter", () => {
  assert.equal(shiftHex("#e08a5c", "#e08a5c", "#2244cc"), "#2244cc");
  const paw = shiftHex("#ebb088", "#e08a5c", "#2244cc");
  assert.notEqual(paw, "#ebb088");
  assert.notEqual(paw, "#2244cc");
  assert.ok(lightness(paw) > lightness("#2244cc"));
  assert.equal(shiftHex("#c9724a", "#e08a5c", "#e08a5c"), "#c9724a");
});

test("applyPalette recolors only the chosen role and does not mutate the character", () => {
  const raw = loadCharacter(SKINS.cat.file);
  const snapshot = JSON.stringify(raw);
  const painted = applyPalette(raw, SKINS.cat.palette, { primary: "#2244cc" });
  assert.equal(JSON.stringify(raw), snapshot);
  assert.equal(painted.colors.body, "#2244cc");
  assert.equal(painted.colors.eyes, raw.colors.eyes);
  assert.equal(painted.style.outline.color, raw.style.outline.color);
  const ear = painted.body.nodes.find((node) => node.color === "#c9724a");
  assert.ok(ear, "secondary ear paint stays put");
  const paw = painted.body.nodes.find((node) => node.color !== "#c9724a" && node.color !== "#f5d0c0");
  assert.ok(paw);
  assert.notEqual(paw.color, "#ebb088");
});

test("an empty override and a default swatch leave the authored art", () => {
  for (const [id, skin] of Object.entries(SKINS)) {
    const raw = loadCharacter(skin.file);
    assert.deepEqual(applyPalette(raw, skin.palette, {}), raw, id);
    assert.deepEqual(applyPalette(raw, skin.palette, { primary: "nope" }), raw, id);
  }
  assert.equal(swatchHex(SKINS.planet.palette, {}, "primary"), "#3f5f8f");
  assert.equal(swatchHex(SKINS.planet.palette, { primary: "#112233" }, "primary"), "#112233");
});

test("stored overrides keep one map per skin and drop bad roles", () => {
  assert.deepEqual(
    normalizeOverrides({
      cat: { primary: "#FF00AA", secondary: "red", extra: "#112233" },
      planet: [],
      ghost: { accent: "#abcdef" },
    }),
    { cat: { primary: "#ff00aa" }, ghost: { accent: "#abcdef" } },
  );
});

test("grouped spark rays stay distinct after a secondary shift", () => {
  const raw = loadCharacter(SKINS.spark.file);
  const painted = applyPalette(raw, SKINS.spark.palette, { secondary: "#88ddff" });
  assert.equal(painted.colors.body, raw.colors.body);
  const rays = new Set(painted.body.nodes.map((node) => node.color));
  assert.equal(rays.size, 3);
  assert.equal(painted.body.nodes[0].color, "#88ddff");
});
