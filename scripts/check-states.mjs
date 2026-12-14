#!/usr/bin/env node
// Status names are copied in places that do not import each other. One dropped
// name (blocked/failed after #50, or the preview cycle in orb.js) leaves hooks,
// the HUD, and the demo disagreeing. Canonical order is STATE_ORDER in
// src/config.js. Pass a repo root to check another tree.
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

function jsStringArray(source, name) {
  const re = new RegExp(`export const ${name} = (?:new Set\\()?\\[([\\s\\S]*?)\\]`);
  const match = source.match(re);
  return match ? quoted(match[1]) : null;
}

function objectKeys(source, name) {
  const re = new RegExp(`export const ${name} = \\{([\\s\\S]*?)\\n\\};`);
  const match = source.match(re);
  if (!match) return null;
  return [...match[1].matchAll(/^\s*([A-Za-z_][\w]*)\s*:/gm)].map((m) => m[1]);
}

function sameMembers(label, got, expected) {
  if (!got) {
    errors.push(`${label} is missing. It has to list the same states as STATE_ORDER in src/config.js.`);
    return;
  }
  const want = new Set(expected);
  const have = new Set(got);
  const missing = [...want].filter((s) => !have.has(s));
  const extra = [...have].filter((s) => !want.has(s));
  if (missing.length || extra.length) {
    const parts = [];
    if (missing.length) parts.push(`missing ${missing.map((s) => JSON.stringify(s)).join(", ")}`);
    if (extra.length) parts.push(`has extra ${extra.map((s) => JSON.stringify(s)).join(", ")}`);
    errors.push(
      `${label} ${parts.join(" and ")}. STATE_ORDER in src/config.js is ${expected.map((s) => JSON.stringify(s)).join(", ")}.`,
    );
  }
}

const config = read("src/config.js");
const order = jsStringArray(config, "STATE_ORDER");
const valid = jsStringArray(config, "VALID_STATES");
const canonical = order ?? valid;
if (!canonical || canonical.length === 0) {
  errors.push("src/config.js has no STATE_ORDER or VALID_STATES array. That list is the status catalogue.");
} else {
  if (order && valid) sameMembers("src/config.js VALID_STATES", valid, order);
  const canonicalSet = new Set(canonical);
  if (canonicalSet.size !== canonical.length) {
    errors.push("src/config.js lists a status twice. STATE_ORDER should name each state once.");
  }

  const chip = jsStringArray(config, "CHIP_STATES");
  if (!chip) {
    errors.push("src/config.js CHIP_STATES is missing. It has to be a subset of STATE_ORDER (the states that keep the HUD chip up).");
  } else {
    const outside = chip.filter((s) => !canonicalSet.has(s));
    if (outside.length) {
      errors.push(
        `src/config.js CHIP_STATES has ${outside.map((s) => JSON.stringify(s)).join(", ")}, which is not in STATE_ORDER. The chip list is a subset, not a second catalogue.`,
      );
    }
  }

  for (const name of ["STATES", "AVATAR_STATE", "AVATAR_SETTLE_AFTER_MS"]) {
    sameMembers(`src/config.js ${name}`, objectKeys(config, name), canonical);
  }

  const py = read("scripts/orbit_status_writer.py");
  const pySet = py.match(/VALID_STATES = frozenset\(\s*\{([^}]+)\}/);
  if (!pySet) {
    errors.push("scripts/orbit_status_writer.py is missing VALID_STATES. It has to name the same states as STATE_ORDER in src/config.js.");
  } else {
    sameMembers("scripts/orbit_status_writer.py VALID_STATES", quoted(pySet[1]), canonical);
  }

  const help = py.match(/help="([^"]*\|[^"]*)"/);
  if (!help) {
    errors.push('scripts/orbit_status_writer.py state help string is missing. It has to name the same states as STATE_ORDER.');
  } else {
    const names = help[1].split("|").map((s) => s.trim()).filter(Boolean);
    sameMembers("scripts/orbit_status_writer.py state help", names, canonical);
  }

  const orb = read("src/orb.js");
  const arrays = /\[([^\[\]]*)\]/g;
  let found;
  while ((found = arrays.exec(orb))) {
    if (!found[1].includes('"')) continue;
    const names = quoted(found[1]);
    if (names.length < 4 || !names.every((s) => canonicalSet.has(s))) continue;
    const line = orb.slice(0, found.index).split("\n").length;
    errors.push(
      `src/orb.js:${line} lists status names on its own (${names.join(", ")}). Walk STATE_ORDER from src/config.js. A second array is how the preview cycle drops a state.`,
    );
  }
}

if (errors.length) {
  console.error(`Status lists disagree (${errors.length}):`);
  for (const err of errors) console.error(`- ${err}`);
  process.exit(1);
}

console.log(`status lists ok (${canonical.join(", ")})`);
