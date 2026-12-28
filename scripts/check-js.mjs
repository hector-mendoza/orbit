#!/usr/bin/env node
// Syntax-check every frontend script and load the module graph CI relies on.
// The loop lived only in ci.yml (#68); check:js missed config/skins/confetti
// imports until a file broke at runtime.
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];

const files = [
  ...readdirSync(join(root, "src")).filter((n) => n.endsWith(".js")).map((n) => join(root, "src", n)),
  ...readdirSync(join(root, "scripts")).filter((n) => n.endsWith(".mjs")).map((n) => join(root, "scripts", n)),
];

for (const file of files) {
  const r = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (r.status !== 0) {
    errors.push(`${file}: ${(r.stderr || r.stdout || "").trim() || "parse failed"}`);
  }
}

const graph = spawnSync(
  process.execPath,
  [
    "--input-type=module",
    "-e",
    "await import('./src/config.js'); await import('./src/skins.js'); await import('./src/confetti.js'); console.log('module graph ok')",
  ],
  { cwd: root, encoding: "utf8" },
);
if (graph.status !== 0) {
  errors.push(`module graph: ${(graph.stderr || graph.stdout || "").trim() || "import failed"}`);
}

if (errors.length) {
  console.error(`JavaScript parse or module graph failed (${errors.length}):`);
  for (const err of errors) console.error(`- ${err}`);
  process.exit(1);
}

console.log(`check:js ok (${files.length} files, module graph)`);