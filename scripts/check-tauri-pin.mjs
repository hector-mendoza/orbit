#!/usr/bin/env node
// Cargo.toml used to require tauri, tauri-build, and tauri-plugin-autostart
// as "2" (^2.0.0 <3.0.0). Dependabot's tauri group then described a patch
// (2.11.5 -> 2.11.6 in #27 and #49) while `cargo update` wrote the newest 2.x
// into Cargo.lock. A tilde pin (~2.11.5) keeps a lockfile-only update inside
// the minor the body can honestly name. Pass a repo root to check another tree.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), "..");
const crates = [
  "tauri",
  "tauri-build",
  "tauri-plugin-autostart",
  "tauri-plugin-notification",
];
const errors = [];

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

function requirement(toml, crate) {
  const direct = toml.match(new RegExp(`^${crate}\\s*=\\s*"([^"]+)"`, "m"));
  if (direct) return direct[1];
  const table = toml.match(new RegExp(`^${crate}\\s*=\\s*\\{([^}]*)\\}`, "m"));
  if (!table) return null;
  return table[1].match(/version\s*=\s*"([^"]+)"/)?.[1] ?? null;
}

function lockVersion(lock, crate) {
  for (const block of lock.split("[[package]]").slice(1)) {
    const name = block.match(/\nname\s*=\s*"([^"]+)"/)?.[1];
    if (name !== crate) continue;
    return block.match(/\nversion\s*=\s*"([^"]+)"/)?.[1] ?? null;
  }
  return null;
}

const toml = read("src-tauri/Cargo.toml");
const lock = read("src-tauri/Cargo.lock");

for (const crate of crates) {
  const req = requirement(toml, crate);
  const locked = lockVersion(lock, crate);
  if (!req) {
    errors.push(`src-tauri/Cargo.toml has no version requirement for ${crate}.`);
    continue;
  }
  if (!locked) {
    errors.push(`src-tauri/Cargo.lock has no package ${crate}.`);
    continue;
  }
  const tilde = req.match(/^~(\d+)\.(\d+)\.(\d+)$/);
  if (!tilde) {
    errors.push(
      `${crate} requires "${req}" but Cargo.lock has ${locked}. Use a tilde pin on that minor (for example ~${locked}). A bare "2" lets cargo update jump minors while Dependabot still describes a patch (#27, #49).`,
    );
    continue;
  }
  const [maj, min, pat] = locked.split(".");
  const patchOk = Number(pat) >= Number(tilde[3]);
  if (maj !== tilde[1] || min !== tilde[2] || !patchOk) {
    errors.push(
      `${crate} requires ${req} but Cargo.lock has ${locked}. The pin and the lock have to share a minor, and the lock patch has to be at least the pin.`,
    );
  }
}

if (errors.length) {
  console.error(`Tauri requirement is wider than the lock (${errors.length}):`);
  for (const err of errors) console.error(`- ${err}`);
  process.exit(1);
}

console.log("tauri pins ok (~minor matches Cargo.lock)");
