#!/usr/bin/env node
// Codex clamps SessionEnd and Interrupt hook timeouts to 3 seconds and warns
// on every session start when hooks.json asks for more (#60 wrote timeout 5
// for every event). Pass a repo root to check another tree.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];
const SHORT_EVENTS = ["SessionEnd", "Interrupt"];
const MAX_SHORT_TIMEOUT = 3;

const home = mkdtempSync(join(tmpdir(), "orbit-codex-hooks-"));
try {
  const installed = spawnSync("python3", [join(root, "scripts/install-codex-hooks.py")], {
    env: { ...process.env, CODEX_HOME: home, HOME: home },
    encoding: "utf8",
  });
  if (installed.status !== 0) {
    errors.push(
      `scripts/install-codex-hooks.py exited ${installed.status}: ${(installed.stderr || installed.stdout || "").trim()}`,
    );
  } else {
    let cfg;
    try {
      cfg = JSON.parse(readFileSync(join(home, "hooks.json"), "utf8"));
    } catch (err) {
      errors.push(`installer did not write readable hooks.json: ${err.message}`);
    }
    const hooks = cfg?.hooks;
    if (!hooks || typeof hooks !== "object") {
      errors.push("installer hooks.json is missing a hooks object.");
    } else {
      for (const event of SHORT_EVENTS) {
        const groups = hooks[event];
        if (!Array.isArray(groups) || groups.length === 0) {
          errors.push(`installer did not register ${event}. Abandoned Codex sessions need that done stamp.`);
          continue;
        }
        for (const group of groups) {
          const handlers = Array.isArray(group?.hooks) ? group.hooks : [group];
          for (const handler of handlers) {
            const timeout = handler?.timeout;
            if (typeof timeout !== "number") {
              errors.push(`${event} hook is missing a numeric timeout. Codex defaults that event to 1s and caps it at ${MAX_SHORT_TIMEOUT}s.`);
              continue;
            }
            if (timeout < 1 || timeout > MAX_SHORT_TIMEOUT) {
              errors.push(
                `${event} hook timeout is ${timeout}s. Codex clamps SessionEnd and Interrupt to ${MAX_SHORT_TIMEOUT}s and warns on every session start.`,
              );
            }
          }
        }
      }
    }
  }
} finally {
  rmSync(home, { recursive: true, force: true });
}

if (errors.length) {
  console.error(`Codex hook timeouts disagree with the 3s cap (${errors.length}):`);
  for (const err of errors) console.error(`- ${err}`);
  process.exit(1);
}

console.log("codex hooks ok (SessionEnd/Interrupt timeout <= 3s)");
