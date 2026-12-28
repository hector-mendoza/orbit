#!/usr/bin/env node
// Dock snap edges are validated in src/dock.js and is_valid_dock_edge in Rust.
// "none" is config-only on the Rust side; compare the named edge tokens.
// Pass a repo root to check another tree.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

const dock = read("src/dock.js");
const exported = dock.match(/(?:export )?const DOCK_SNAP_EDGES = \[([^\]]*)\]/);
const jsFromExport = exported ? [...exported[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) : null;

const jsFromFn = new Set();
const fn = dock.match(/function isEdge\(edge\) \{([\s\S]*?)\n\}/);
if (fn) {
  for (const m of fn[1].matchAll(/edge === "([^"]+)"/g)) jsFromFn.add(m[1]);
}

const lib = read("src-tauri/src/lib.rs");
const rustEdges = new Set();
const matches = lib.match(/fn is_valid_dock_edge[\s\S]*?matches!\([\s\S]*?\)/);
if (matches) {
  for (const m of matches[0].matchAll(/"([^"]+)"/g)) {
    const e = m[1];
    if (e !== "none") rustEdges.add(e);
  }
}

const jsEdges = jsFromExport ?? [...jsFromFn].sort();
if (!jsEdges.length) {
  errors.push(
    "src/dock.js has no DOCK_SNAP_EDGES export and isEdge could not be parsed. Export the snap edge list once.",
  );
} else if (!exported) {
  errors.push(
    "src/dock.js is missing const DOCK_SNAP_EDGES. isEdge and check:dock-edges need one catalogue.",
  );
}

if (jsEdges.length && rustEdges.size) {
  const jsSet = new Set(jsEdges);
  const missingRust = [...jsSet].filter((e) => !rustEdges.has(e));
  const extraRust = [...rustEdges].filter((e) => !jsSet.has(e));
  if (missingRust.length || extraRust.length) {
    errors.push(
      `Dock snap edges disagree: JS ${jsEdges.join(", ")} vs Rust (without none) ${[...rustEdges].join(", ")}.`,
    );
  }
}

if (fn && exported) {
  for (const e of jsFromFn) {
    if (!jsFromExport.includes(e)) {
      errors.push(`isEdge lists ${JSON.stringify(e)} but DOCK_SNAP_EDGES does not.`);
    }
  }
}

if (errors.length) {
  console.error(`Dock edge catalogues disagree (${errors.length}):`);
  for (const err of errors) console.error(`- ${err}`);
  process.exit(1);
}

console.log(`dock edges ok (${jsEdges.join(", ")})`);