#!/usr/bin/env node
// Source ids are canonicalized in one place: normalize_source_id in
// src-tauri/src/lib.rs, which writes the id onto the status record.
// orb.js used to fold `claude` / `claude-code` itself and also read a
// top-level payload.source copy (#52). Pass a repo root to check another tree.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

const lib = read("src-tauri/src/lib.rs");
if (!lib.includes("fn normalize_source_id")) {
  errors.push(
    "src-tauri/src/lib.rs is missing normalize_source_id. That function is the only claude / claude-code alias. The UI reads status.source.",
  );
}

const payload = lib.match(/pub struct StatusPayload \{([\s\S]*?)\n\}/);
if (!payload) {
  errors.push("src-tauri/src/lib.rs is missing struct StatusPayload.");
} else if (/^\s*source\s*:/m.test(payload[1])) {
  errors.push(
    "StatusPayload.source duplicates status.source. ensure_status_source already stamps and canonicalizes the record. Delete the top-level field.",
  );
}

const alias = /(['"])claude\1/;
const jsFiles = readdirSync(join(root, "src")).filter((name) => name.endsWith(".js"));
for (const name of jsFiles) {
  const rel = `src/${name}`;
  const text = read(rel);
  if (text.includes("normalizeSourceId")) {
    errors.push(
      `${rel} normalizes source ids (normalizeSourceId). Read status.source; Rust already canonicalized it.`,
    );
  }
  if (alias.test(text)) {
    errors.push(
      `${rel} has its own "claude" alias. The alias lives in normalize_source_id in src-tauri/src/lib.rs.`,
    );
  }
  if (/payload\.source/.test(text)) {
    errors.push(
      `${rel} reads payload.source. The merge id is status.source only; a top-level copy can disagree with the record.`,
    );
  }
}

if (errors.length) {
  console.error(`Source id has more than one home (${errors.length}):`);
  for (const err of errors) console.error(`- ${err}`);
  process.exit(1);
}

console.log("source id ok (normalize_source_id -> status.source)");
