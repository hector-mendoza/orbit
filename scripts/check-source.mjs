#!/usr/bin/env node
// Source ids are canonicalized in one place: normalize_source_id in
// src-tauri/src/lib.rs, which writes the id onto the status record.
// orb.js used to fold `claude` / `claude-code` itself and also read a
// top-level payload.source copy (#52). The known-agent catalogue lives in
// AGENT_SOURCES in src/config.js; orb.js must not re-list those ids (#60
// copied claude-code / cursor / codex into a Set and a preview array).
// Pass a repo root to check another tree.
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

function quoted(block) {
  return [...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

function sameMembers(label, got, expected) {
  const want = new Set(expected);
  const have = new Set(got);
  const missing = [...want].filter((s) => !have.has(s));
  const extra = [...have].filter((s) => !want.has(s));
  if (missing.length || extra.length) {
    const parts = [];
    if (missing.length) parts.push(`missing ${missing.map((s) => JSON.stringify(s)).join(", ")}`);
    if (extra.length) parts.push(`has extra ${extra.map((s) => JSON.stringify(s)).join(", ")}`);
    errors.push(`${label} ${parts.join(" and ")}. AGENT_SOURCES in src/config.js is the catalogue.`);
  }
}

const config = read("src/config.js");
const sourcesMatch = config.match(/export const AGENT_SOURCES = \[([\s\S]*?)\];/);
const sources = sourcesMatch ? quoted(sourcesMatch[1]) : null;
if (!sources || sources.length === 0) {
  errors.push(
    "src/config.js has no AGENT_SOURCES array. That list is the known-agent catalogue the glyph flash and preview cycle walk.",
  );
} else {
  const sourceSet = new Set(sources);
  if (sourceSet.size !== sources.length) {
    errors.push("src/config.js lists a source twice. AGENT_SOURCES should name each id once.");
  }
  if (sources.includes("claude")) {
    errors.push(
      'src/config.js AGENT_SOURCES has "claude". The canonical id is claude-code; normalize_source_id folds the alias.',
    );
  }

  const glyphMatch = config.match(/export const SOURCE_GLYPH = \{([\s\S]*?)\n\};/);
  const glyphs = glyphMatch
    ? [...glyphMatch[1].matchAll(/^\s*(?:"([^"]+)"|([A-Za-z_][\w-]*))\s*:/gm)].map((m) => m[1] || m[2])
    : null;
  if (!glyphs || glyphs.length === 0) {
    errors.push(
      "src/config.js has no SOURCE_GLYPH map. Each AGENT_SOURCES id needs a one-glyph HUD label.",
    );
  } else {
    sameMembers("src/config.js SOURCE_GLYPH keys", glyphs, sources);
  }

  const orb = read("src/orb.js");
  if (/function\s+sourceGlyph\s*\(/.test(orb) && /if\s*\(\s*id\s*===/.test(orb.split("function sourceGlyph")[1]?.slice(0, 400) ?? "")) {
    errors.push(
      "src/orb.js sourceGlyph re-lists agent ids. Read SOURCE_GLYPH from src/config.js so a new AGENT_SOURCES entry gets a glyph.",
    );
  }
  const arrays = /\[([^\[\]]*)\]/g;
  let found;
  while ((found = arrays.exec(orb))) {
    if (!found[1].includes('"')) continue;
    const names = quoted(found[1]);
    if (names.length < 2 || !names.every((s) => sourceSet.has(s))) continue;
    const line = orb.slice(0, found.index).split("\n").length;
    errors.push(
      `src/orb.js:${line} lists source ids on its own (${names.join(", ")}). Walk AGENT_SOURCES from src/config.js. A second array is how a new source misses the glyph flash or the preview cycle.`,
    );
  }
}

if (errors.length) {
  console.error(`Source id has more than one home (${errors.length}):`);
  for (const err of errors) console.error(`- ${err}`);
  process.exit(1);
}

console.log("source id ok (normalize_source_id -> status.source)");
