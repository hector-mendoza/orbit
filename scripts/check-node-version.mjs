#!/usr/bin/env node
// Node 24 landed in CI and all release jobs in #68, but four literal
// node-version strings can drift on the next bump. Single source: .nvmrc.
// Pass a repo root to check another tree.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];

const nvmrcPath = join(root, ".nvmrc");
if (!existsSync(nvmrcPath)) {
  errors.push(".nvmrc is missing. Workflows should use node-version-file with one Node major.");
} else {
  const want = readFileSync(nvmrcPath, "utf8").trim();
  if (!/^\d+$/.test(want)) {
    errors.push(`.nvmrc should be a single major version (got ${JSON.stringify(want)}).`);
  } else {
    const wfDir = join(root, ".github/workflows");
    if (existsSync(wfDir)) {
      for (const name of readdirSync(wfDir).filter((n) => n.endsWith(".yml"))) {
        const text = readFileSync(join(wfDir, name), "utf8");
        for (const block of text.split(/uses:\s*actions\/setup-node@v\d+/)) {
          if (!block.includes("node-version")) continue;
          if (block.includes("node-version-file:")) {
            const file = block.match(/node-version-file:\s*['"]?([^'"\s]+)/)?.[1];
            if (file !== ".nvmrc") {
              errors.push(
                `${name} setup-node node-version-file is ${file ?? "?"}, not .nvmrc. Point every job at the repo root .nvmrc.`,
              );
            }
            continue;
          }
          const lit = block.match(/node-version:\s*['"]?([^'"\s]+)/)?.[1];
          if (lit && lit !== want) {
            errors.push(
              `${name} pins node-version ${JSON.stringify(lit)} but .nvmrc is ${want}. Use node-version-file: '.nvmrc' instead of a literal.`,
            );
          } else if (lit) {
            errors.push(
              `${name} still uses a literal node-version. Switch to node-version-file: '.nvmrc' so the version has one home.`,
            );
          }
        }
      }
    }
  }
}

if (errors.length) {
  console.error(`Node version sources disagree (${errors.length}):`);
  for (const err of errors) console.error(`- ${err}`);
  process.exit(1);
}

console.log("node version ok (.nvmrc drives setup-node)");