#!/usr/bin/env node
// Hook installers map events → Orbit states in three Python blobs. A typo
// (or a name dropped from STATE_ORDER) writes garbage into ~/.claude-orb.
// Pass a repo root to check another tree.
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

function eventStatesFromBlock(block) {
  return [...block.matchAll(/:\s*"([^"]+)"/g)].map((m) => m[1]);
}

function pyEventStates(source, label) {
  const block = source.match(/EVENTS\s*=\s*\{([\s\S]*?)\n\}/);
  if (!block) {
    errors.push(`${label} is missing an EVENTS map.`);
    return [];
  }
  return eventStatesFromBlock(block[1]);
}

const canonical = jsStringArray(read("src/config.js"), "STATE_ORDER");
if (!canonical?.length) {
  console.error("src/config.js STATE_ORDER is missing.");
  process.exit(1);
}
const allowed = new Set(canonical);

const installers = [
  { label: "Cursor hooks", states: pyEventStates(read("scripts/install-cursor-hooks.py"), "Cursor hooks") },
  { label: "Codex hooks", states: pyEventStates(read("scripts/install-codex-hooks.py"), "Codex hooks") },
];

const installSh = read("scripts/install.sh");
const claudeBlock = installSh.match(/EVENTS = \{([\s\S]*?)\n\}/);
if (!claudeBlock) {
  errors.push("scripts/install.sh is missing Claude EVENTS map.");
} else {
  installers.push({ label: "Claude hooks (install.sh)", states: eventStatesFromBlock(claudeBlock[1]) });
}

for (const { label, states } of installers) {
  const bad = [...new Set(states)].filter((s) => !allowed.has(s));
  if (bad.length) {
    errors.push(
      `${label} maps hooks to ${bad.map((s) => JSON.stringify(s)).join(", ")}, which is not in STATE_ORDER (${canonical.join(", ")}).`,
    );
  }
}

if (errors.length) {
  console.error(`Hook installer state maps disagree (${errors.length}):`);
  for (const err of errors) console.error(`- ${err}`);
  process.exit(1);
}

console.log(`hook states ok (${installers.length} installers ⊆ STATE_ORDER)`);