#!/usr/bin/env node
// Fail when the release version differs across the files a bump has to touch.
// Pass a repo root as the first argument to check another tree.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), "..");

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

function cargoPackageVersion(toml) {
  const section = toml.split(/\n\[/)[0];
  return section.match(/^version\s*=\s*"([^"]+)"/m)?.[1] ?? null;
}

function cargoLockOrbitVersion(lock) {
  for (const block of lock.split("[[package]]").slice(1)) {
    const name = block.match(/name\s*=\s*"([^"]+)"/);
    if (name?.[1] !== "orbit") continue;
    return block.match(/version\s*=\s*"([^"]+)"/)?.[1] ?? null;
  }
  return null;
}

const pkg = JSON.parse(read("package.json"));
const npmLock = JSON.parse(read("package-lock.json"));
const tauri = JSON.parse(read("src-tauri/tauri.conf.json"));

const found = {
  "package.json": pkg.version ?? null,
  "package-lock.json": npmLock.version ?? null,
  'package-lock.json packages[""]': npmLock.packages?.[""]?.version ?? null,
  "src-tauri/Cargo.toml": cargoPackageVersion(read("src-tauri/Cargo.toml")),
  "src-tauri/Cargo.lock (package orbit)": cargoLockOrbitVersion(read("src-tauri/Cargo.lock")),
  "src-tauri/tauri.conf.json": tauri.version ?? null,
};

const distinct = [...new Set(Object.values(found))];
if (distinct.length === 1 && distinct[0]) {
  console.log(`versions ok (${distinct[0]})`);
  process.exit(0);
}

console.error(
  "Version drift. Bump these together: package.json, package-lock.json, src-tauri/Cargo.toml, src-tauri/Cargo.lock, and src-tauri/tauri.conf.json.",
);
for (const [file, version] of Object.entries(found)) {
  console.error(`- ${file}: ${version ?? "(missing)"}`);
}
process.exit(1);
