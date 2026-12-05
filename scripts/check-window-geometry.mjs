#!/usr/bin/env node
// The orb's normal size lives in two places that have to move together:
// DOCK.normalW/normalH in src/dock.js (setSize) and the orb window in
// src-tauri/tauri.conf.json (the size at launch). Compact size lives in
// DOCK.compactW/compactH. Agent docs must not copy either pair — the copied
// "196×186" in frontend-pet.mdc survived after compact became 156×148.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

const dock = read("src/dock.js");
function dockNum(name) {
  const match = dock.match(new RegExp(`\\b${name}:\\s*(\\d+)`));
  if (!match) {
    errors.push(`src/dock.js is missing DOCK.${name}. Window sizes live on the DOCK object.`);
    return null;
  }
  return Number(match[1]);
}

const normalW = dockNum("normalW");
const normalH = dockNum("normalH");
const compactW = dockNum("compactW");
const compactH = dockNum("compactH");

if (normalW != null && normalH != null) {
  const tauri = JSON.parse(read("src-tauri/tauri.conf.json"));
  const win = (tauri.app?.windows ?? []).find((w) => w.label === "orb") ?? tauri.app?.windows?.[0];
  if (!win) {
    errors.push("src-tauri/tauri.conf.json has no orb window. The launch size has to match DOCK.normalW/normalH in src/dock.js.");
  } else if (win.width !== normalW || win.height !== normalH) {
    errors.push(
      `src-tauri/tauri.conf.json orb window is ${win.width}×${win.height} but src/dock.js DOCK.normalW/normalH is ${normalW}×${normalH}. Launch size and setSize have to match; change both.`,
    );
  }
}

if (existsSync(join(root, "src/styles.css")) && normalW != null) {
  const css = read("src/styles.css");
  const allowedW = new Set([normalW, compactW]);
  const allowedH = new Set([normalH, compactH]);
  for (const match of css.matchAll(/--window-w:\s*(\d+)px/g)) {
    if (!allowedW.has(Number(match[1]))) {
      errors.push(
        `src/styles.css --window-w is ${match[1]}px, not DOCK.normalW (${normalW}) or DOCK.compactW (${compactW}) in src/dock.js.`,
      );
    }
  }
  for (const match of css.matchAll(/--window-h:\s*(\d+)px/g)) {
    if (!allowedH.has(Number(match[1]))) {
      errors.push(
        `src/styles.css --window-h is ${match[1]}px, not DOCK.normalH (${normalH}) or DOCK.compactH (${compactH}) in src/dock.js.`,
      );
    }
  }
}

const prose = [
  ".cursor/rules/frontend-pet.mdc",
  ".cursor/rules/orbit-core.mdc",
  ".cursor/rules/tauri-rust.mdc",
  ".cursor/rules/avatar-skins.mdc",
  "AGENTS.md",
  "CONTRIBUTING.md",
];
for (const rel of prose) {
  const path = join(root, rel);
  if (!existsSync(path)) continue;
  const text = readFileSync(path, "utf8");
  for (const match of text.matchAll(/(\d+)\s*[×x]\s*(\d+)/g)) {
    errors.push(
      `${rel} copies a window size (${match[0]}). Delete it. Normal size is DOCK.normalW/normalH in src/dock.js and the orb window in src-tauri/tauri.conf.json; compact size is DOCK.compactW/compactH. npm run check:geometry compares the two normal sizes.`,
    );
  }
}

if (errors.length) {
  console.error(`Window geometry drift (${errors.length}):`);
  for (const err of errors) console.error(`- ${err}`);
  process.exit(1);
}
console.log(`window geometry ok (${normalW}×${normalH}, compact ${compactW}×${compactH})`);
