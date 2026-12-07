#!/usr/bin/env node
/**
 * Single skin catalogue: src/skins.js.
 *
 * Tray labels are generated into src-tauri/src/skins_catalog.rs.
 *   npm run gen:skins     write the rust catalog
 *   npm run check:skins   fail if anything drifted
 *
 * Pass a repo root as the first argument to check another tree (used to
 * prove this fails on the old hand-synced lists).
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const write = args.includes("--write");
const rootArg = args.find((a) => !a.startsWith("--"));
const root = rootArg ? rootArg : join(dirname(fileURLToPath(import.meta.url)), "..");

const errors = [];

function englishLabel(skin) {
  if (!skin || skin.label == null) return "";
  if (typeof skin.label === "string") return skin.label;
  return skin.label.en ?? "";
}

function spanishLabel(skin) {
  if (!skin || typeof skin.label !== "object" || skin.label == null) return "";
  return skin.label.es ?? "";
}

async function importLooseModule(file) {
  // Data URL so this works without `"type": "module"` in package.json, and
  // without Node's typeless-package reparse warning. The files have no imports.
  const source = readFileSync(file, "utf8");
  return import(`data:text/javascript,${encodeURIComponent(source)}`);
}

let SKIN_ORDER;
let SKINS;
let DEFAULT_SKIN;
let paletteProblems;
try {
  ({ SKIN_ORDER, SKINS } = await importLooseModule(join(root, "src/skins.js")));
  ({ DEFAULT_SKIN } = await importLooseModule(join(root, "src/config.js")));
  // The checker lives next to this script. Character JSON and the catalogue
  // come from `root`, so a fixture tree can fail the palette rule on purpose.
  ({ paletteProblems } = await importLooseModule(
    join(dirname(fileURLToPath(import.meta.url)), "../src/palette.js"),
  ));
} catch (err) {
  console.error(`Could not import src/skins.js, src/config.js, and src/palette.js (checker) from ${root}`);
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}

if (!Array.isArray(SKIN_ORDER) || SKIN_ORDER.length === 0) {
  errors.push("src/skins.js SKIN_ORDER must be a non-empty array of skin ids.");
}
if (!SKINS || typeof SKINS !== "object") {
  errors.push("src/skins.js SKINS must be an object keyed by skin id.");
}

const order = Array.isArray(SKIN_ORDER) ? SKIN_ORDER : [];
const catalog = SKINS && typeof SKINS === "object" ? SKINS : {};
const seen = new Set();
for (const id of order) {
  if (typeof id !== "string" || !/^[a-z0-9-]+$/.test(id)) {
    errors.push(
      `SKIN_ORDER id ${JSON.stringify(id)} is not a lowercase slug. Use that slug as the src/skins.js key and the character filename.`,
    );
    continue;
  }
  if (seen.has(id)) {
    errors.push(`SKIN_ORDER lists ${JSON.stringify(id)} more than once.`);
    continue;
  }
  seen.add(id);
  const skin = catalog[id];
  if (!skin) {
    errors.push(
      `SKIN_ORDER includes ${JSON.stringify(id)} but SKINS has no entry. Add it to SKINS in src/skins.js.`,
    );
    continue;
  }
  const en = englishLabel(skin);
  if (!en) {
    errors.push(`SKINS.${id} is missing label.en in src/skins.js (the tray uses the English label).`);
  }
  if (typeof skin.file !== "string" || skin.file === "") {
    errors.push(`SKINS.${id} is missing file in src/skins.js (characters/<id>.avatar.json).`);
    continue;
  }
  const abs = join(root, "src", skin.file);
  if (!existsSync(abs)) {
    errors.push(
      `SKINS.${id}.file points at src/${skin.file}, which is missing. Add the character file or fix the path in src/skins.js.`,
    );
  } else {
    try {
      const character = JSON.parse(readFileSync(abs, "utf8"));
      for (const problem of paletteProblems(id, skin.palette, character)) errors.push(problem);
    } catch (err) {
      errors.push(
        `SKINS.${id} character file src/${skin.file} is not valid JSON (${err instanceof Error ? err.message : err}).`,
      );
    }
  }
  const stem = basename(skin.file, ".avatar.json");
  if (stem !== id) {
    errors.push(
      `SKINS.${id}.file is ${skin.file}; the filename stem must be ${id}.avatar.json so the character id and the catalogue id stay the same.`,
    );
  }
}

for (const id of Object.keys(catalog)) {
  if (!seen.has(id)) {
    errors.push(
      `SKINS.${id} is not in SKIN_ORDER. Add it to SKIN_ORDER in src/skins.js or delete the entry.`,
    );
  }
}

const charactersDir = join(root, "src/characters");
if (existsSync(charactersDir)) {
  for (const name of readdirSync(charactersDir)) {
    if (!name.endsWith(".avatar.json")) continue;
    const id = basename(name, ".avatar.json");
    if (!seen.has(id)) {
      errors.push(
        `src/characters/${name} is not registered. Add ${JSON.stringify(id)} to SKIN_ORDER and SKINS in src/skins.js.`,
      );
    }
  }
}

if (typeof DEFAULT_SKIN !== "string" || !seen.has(DEFAULT_SKIN)) {
  errors.push(
    `src/config.js DEFAULT_SKIN ${JSON.stringify(DEFAULT_SKIN)} is not in SKIN_ORDER. Point it at a src/skins.js id.`,
  );
}

function rustCatalog() {
  const lines = order
    .filter((id) => catalog[id] && englishLabel(catalog[id]))
    .map((id) => `    ("${id}", "${englishLabel(catalog[id]).replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"),`);
  return `// Generated from src/skins.js by \`npm run gen:skins\`. Do not edit.
// Tray order is SKIN_ORDER; tray label is label.en. Default is config.js DEFAULT_SKIN.
pub const SKINS: &[(&str, &str)] = &[
${lines.join("\n")}
];

pub const DEFAULT_SKIN: &str = "${typeof DEFAULT_SKIN === "string" ? DEFAULT_SKIN : ""}";
`;
}

const catalogPath = join(root, "src-tauri/src/skins_catalog.rs");
const expected = rustCatalog();

if (errors.length === 0 && write) {
  writeFileSync(catalogPath, expected);
  const fmt = spawnSync("rustfmt", ["--edition", "2021", catalogPath], { encoding: "utf8" });
  if (fmt.status !== 0 && fmt.error?.code !== "ENOENT") {
    errors.push(`rustfmt failed on src-tauri/src/skins_catalog.rs: ${fmt.stderr || fmt.stdout}`);
  }
}

if (errors.length === 0) {
  if (!existsSync(catalogPath)) {
    errors.push(
      "src-tauri/src/skins_catalog.rs is missing. Run npm run gen:skins. Tray skins are generated from src/skins.js; do not add a SKINS array to src-tauri/src/lib.rs.",
    );
  } else {
    const actual = readFileSync(catalogPath, "utf8");
    if (actual !== expected) {
      errors.push(
        "src-tauri/src/skins_catalog.rs does not match src/skins.js. Run npm run gen:skins. Change labels and order in src/skins.js (label.en, SKIN_ORDER) and the default in src/config.js DEFAULT_SKIN — do not edit the generated file.",
      );
    }
  }
}

const libPath = join(root, "src-tauri/src/lib.rs");
if (existsSync(libPath)) {
  const lib = readFileSync(libPath, "utf8");
  if (/const SKINS\s*:/.test(lib)) {
    errors.push(
      "src-tauri/src/lib.rs defines a SKINS list by hand. Delete it and `mod skins_catalog;` instead. Run npm run gen:skins — tray labels come from src/skins.js.",
    );
  }
  if (!lib.includes("mod skins_catalog;")) {
    errors.push(
      "src-tauri/src/lib.rs must `mod skins_catalog;` and use that SKINS list. Run npm run gen:skins; do not keep a second copy of the skin ids.",
    );
  }
}

const galleryPath = join(root, "src/gallery.html");
if (existsSync(galleryPath)) {
  const gallery = readFileSync(galleryPath, "utf8");
  if (/const skins\s*=\s*\[/.test(gallery) || /id:\s*"planet"/.test(gallery)) {
    errors.push(
      'src/gallery.html hardcodes skin ids. Import SKIN_ORDER and SKINS from src/skins.js and iterate those, so a new skin cannot be left out of the gallery.',
    );
  }
  if (!gallery.includes("SKIN_ORDER")) {
    errors.push(
      "src/gallery.html must iterate SKIN_ORDER from src/skins.js. Do not keep a separate skin list in the gallery.",
    );
  }
}

const readmePath = join(root, "README.md");
if (existsSync(readmePath)) {
  const readme = readFileSync(readmePath, "utf8");
  const countPhrase = `${order.length} Avatar Lab skins`;
  if (!readme.includes(countPhrase)) {
    errors.push(
      `README.md must include "${countPhrase}" (the Looks count). It is ${order.length} because that is SKIN_ORDER.length in src/skins.js — do not leave a stale count like "Six".`,
    );
  }
  for (const id of order) {
    const skin = catalog[id];
    if (!skin) continue;
    if (!readme.includes(`\`${id}\``)) {
      errors.push(
        `README.md is missing skin id \`${id}\`. Add it to the Looks table. Ids come from SKIN_ORDER in src/skins.js.`,
      );
    }
    const en = englishLabel(skin);
    if (en && !readme.includes(en)) {
      errors.push(
        `README.md is missing the English skin label "${en}" for \`${id}\`. The Looks table should use label.en from src/skins.js.`,
      );
    }
    const es = spanishLabel(skin);
    if (es && !readme.includes(es)) {
      errors.push(
        `README.md is missing the Spanish skin label "${es}" for \`${id}\`. It is label.es in src/skins.js.`,
      );
    }
  }
}

if (errors.length) {
  console.error(`Skin catalogue drift (${errors.length}):`);
  for (const err of errors) console.error(`- ${err}`);
  process.exit(1);
}

if (write) console.log(`wrote ${catalogPath}`);
else console.log("skin catalogue ok");
