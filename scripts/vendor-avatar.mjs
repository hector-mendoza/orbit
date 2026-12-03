#!/usr/bin/env node
/** Rebuild the vendored @bible-strong/avatar-web ESM bundle under src/vendor/. */
import { build } from "esbuild";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outfile = join(root, "src/vendor/avatar-web.js");

mkdirSync(dirname(outfile), { recursive: true });

await build({
  entryPoints: [join(root, "node_modules/@bible-strong/avatar-web/dist/index.js")],
  bundle: true,
  format: "esm",
  outfile,
  minify: true,
  logLevel: "info",
});

console.log(`wrote ${outfile}`);
