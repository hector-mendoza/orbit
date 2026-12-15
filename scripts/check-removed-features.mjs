#!/usr/bin/env node
// Fails if the features removed in 4011c2f come back: token accumulation
// (usage.json / tokens_total / accumulate_tokens) and the hide-project toggle.
// Pass a repo root to check another tree.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), "..");

const forbidden = [
  {
    needle: "accumulate_tokens",
    fix: "Delete it. Token accumulation was removed in 4011c2f. The status record is state, source, project, cwd, timestamp, session_id.",
  },
  {
    needle: "tokens_total",
    fix: "Delete it. Do not write tokens_total. Token accumulation was removed in 4011c2f.",
  },
  {
    needle: "usage.json",
    fix: "Delete it. Do not write ~/.claude-orb/usage.json. Token accumulation was removed in 4011c2f.",
  },
  {
    needle: "hide_project",
    fix: "Delete it. The hide-project tray toggle was removed in 4011c2f. The HUD stays the working label only.",
  },
  {
    needle: "hide-project",
    fix: "Delete it. The hide-project tray toggle was removed in 4011c2f. The HUD stays the working label only.",
  },
  {
    needle: "hideProject",
    fix: "Delete it. The hide-project tray toggle was removed in 4011c2f. The HUD stays the working label only.",
  },
];

const files = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name === "vendor" || name === "target" || name === "characters" || name === "icons") continue;
    const path = join(dir, name);
    const st = statSync(path);
    if (st.isDirectory()) {
      walk(path);
      continue;
    }
    if (/\.(js|mjs|css|html|rs|py|sh)$/.test(name)) files.push(path);
  }
}
walk(join(root, "src"));
walk(join(root, "src-tauri/src"));
for (const rel of [
  "scripts/orbit_status_writer.py",
  "scripts/update-status.sh",
  "scripts/install.sh",
  "scripts/install-cursor-hooks.py",
  "scripts/install-codex-hooks.py",
]) {
  files.push(join(root, rel));
}

const hits = [];
for (const path of files) {
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    continue;
  }
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    for (const rule of forbidden) {
      if (lines[i].includes(rule.needle)) {
        hits.push({ file: relative(root, path), line: i + 1, ...rule });
      }
    }
  }
}

if (hits.length) {
  console.error(`Removed feature came back (${hits.length}):`);
  for (const hit of hits) {
    console.error(`- ${hit.file}:${hit.line} contains ${hit.needle}. ${hit.fix}`);
  }
  process.exit(1);
}
console.log("removed features still gone");
