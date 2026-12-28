#!/usr/bin/env node
// Frontend CI must not fork npm run check:js — extra import() lived only in ci.yml.
// Pass a repo root to check another tree.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];
const ci = readFileSync(join(root, ".github/workflows/ci.yml"), "utf8");

if (!/name:\s*Parse-check every script/.test(ci)) {
  errors.push(".github/workflows/ci.yml is missing the Parse-check every script step.");
}
if (/for f in src\/\*\.js/.test(ci)) {
  errors.push(
    "ci.yml still inlines node --check. Delete the loop; npm run check:js is the single parse + module graph check.",
  );
}
if (!/npm run check:js/.test(ci)) {
  errors.push(
    "ci.yml does not run npm run check:js. The module graph import belongs in scripts/check-js.mjs, not a CI-only one-off.",
  );
}

if (errors.length) {
  console.error(`CI frontend checks disagree with package.json (${errors.length}):`);
  for (const err of errors) console.error(`- ${err}`);
  process.exit(1);
}

console.log("ci parity ok (frontend parse-check uses npm run check:js)");