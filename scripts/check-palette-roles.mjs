#!/usr/bin/env node
// Recolor roles are primary / secondary / accent in src/palette.js and
// COLOR_ROLES in src-tauri/src/lib.rs. Pass a repo root to check another tree.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

function quoted(block) {
  return [...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

const palette = read("src/palette.js");
const js = palette.match(/export const PALETTE_ROLES = \[([^\]]*)\]/);
const jsRoles = js ? quoted(js[1]) : null;

const lib = read("src-tauri/src/lib.rs");
const rust = lib.match(/const COLOR_ROLES[^=]*=\s*\[([^\]]*)\]/);
const rustRoles = rust ? quoted(rust[1]) : null;

function same(label, a, b) {
  if (!a || !b) {
    errors.push(`${label} is missing. JS uses PALETTE_ROLES; Rust uses COLOR_ROLES.`);
    return;
  }
  if (a.join(",") !== b.join(",")) {
    errors.push(
      `${label}: src/palette.js has ${a.join(", ")} but src-tauri/src/lib.rs has ${b.join(", ")}.`,
    );
  }
}

same("Palette roles", jsRoles, rustRoles);

if (errors.length) {
  console.error(`Palette role lists disagree (${errors.length}):`);
  for (const err of errors) console.error(`- ${err}`);
  process.exit(1);
}

console.log(`palette roles ok (${jsRoles.join(", ")})`);