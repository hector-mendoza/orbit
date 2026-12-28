#!/usr/bin/env node
// Tray chime + OS notify eligibility is "done" and "waiting" in three places
// (config.js, alerts.js, NOTIFY_STATES in lib.rs). A second Set in alerts.js is
// how a new state lights sound but not notify. Pass a repo root to check another tree.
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

function sameMembers(label, got, expected) {
  if (!got) {
    errors.push(`${label} is missing. It has to list the same states as NOTIFY_STATES in src/config.js.`);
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
    errors.push(`${label} ${parts.join(" and ")}. NOTIFY_STATES in src/config.js is the catalogue.`);
  }
}

const config = read("src/config.js");
const notify = jsStringArray(config, "NOTIFY_STATES");
if (!notify || notify.length === 0) {
  errors.push(
    "src/config.js has no NOTIFY_STATES array. Chime and OS notify eligibility belong next to STATE_ORDER.",
  );
}

const alerts = read("src/alerts.js");
if (/const\s+CHIME_STATES\b/.test(alerts)) {
  errors.push(
    "src/alerts.js defines CHIME_STATES locally. Import NOTIFY_STATES from src/config.js instead.",
  );
}
if (!alerts.includes("NOTIFY_STATES")) {
  errors.push("src/alerts.js does not import NOTIFY_STATES from src/config.js.");
}

const lib = read("src-tauri/src/lib.rs");
const rust = lib.match(/const NOTIFY_STATES[^=]*=\s*&\[([^\]]*)\]/);
const rustList = rust ? quoted(rust[1]) : null;
if (!rustList) {
  errors.push("src-tauri/src/lib.rs is missing NOTIFY_STATES.");
} else if (notify) {
  sameMembers("src-tauri/src/lib.rs NOTIFY_STATES", rustList, notify);
}

if (errors.length) {
  console.error(`Notify/chime state lists disagree (${errors.length}):`);
  for (const err of errors) console.error(`- ${err}`);
  process.exit(1);
}

console.log(`notify states ok (${notify.join(", ")})`);