#!/usr/bin/env node
// Locks the macOS blank-pet fix (41b90e7) and the desktop halo removal.
// A persistent <canvas>, an SVG CSS filter, a confetti layer above the avatar,
// a missing 'unsafe-eval' in the webview CSP, or an opaque window clear color
// all paint the pet black or leave it empty. A #glow radial-gradient (or a
// backdrop-filter) composites as a blurred box behind the pet on the
// transparent window. Pass a repo root to check another tree.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!--[\s\S]*?-->/g, "");
}

const html = stripComments(read("src/index.html"));
if (/<canvas\b/i.test(html)) {
  errors.push(
    "src/index.html has a <canvas>. Do not put one in the pet page. macOS WKWebView paints a persistent canvas opaque black in this transparent window (41b90e7). Create the confetti canvas in orb.js only while particles exist, then remove it.",
  );
}

const css = stripComments(read("src/styles.css"));
if (/filter\s*:/.test(css)) {
  errors.push(
    "src/styles.css sets a CSS filter. Remove it. WKWebView paints filtered layers black in this transparent window (41b90e7).",
  );
}
if (/backdrop-filter\s*:/.test(css)) {
  errors.push(
    "src/styles.css sets backdrop-filter. That blurs the desktop into a box behind the pet. Remove it.",
  );
}
if (/radial-gradient\s*\(/.test(css) || /#glow\b/.test(css)) {
  errors.push(
    "src/styles.css paints a glow disc (#glow / radial-gradient). On the transparent window that disc composites as a blurred halo behind the pet. Keep state color on the HUD chip via --glow-color.",
  );
}
if (/id=["']glow["']/.test(html)) {
  errors.push(
    'src/index.html has <div id="glow">. That layer is the halo behind the pet. Remove it.',
  );
}

function zIndex(selector) {
  const body = css.match(new RegExp(`${selector}\\s*\\{([^}]*)\\}`));
  const z = body?.[1]?.match(/z-index:\s*(\d+)/);
  return z ? Number(z[1]) : null;
}

const avatarZ = zIndex("#avatar-host");
const confettiZ = zIndex("#confetti");
if (avatarZ == null || confettiZ == null || avatarZ <= confettiZ) {
  errors.push(
    `#avatar-host z-index (${avatarZ}) must stay above #confetti (${confettiZ}). A canvas above the SVG blacks out the pet in the transparent WKWebView (41b90e7).`,
  );
}

const tauri = JSON.parse(read("src-tauri/tauri.conf.json"));
const csp = String(tauri.app?.security?.csp ?? "");
const scriptSrc = csp.split(";").map((part) => part.trim()).find((part) => part.startsWith("script-src"));
if (!scriptSrc || !scriptSrc.includes("'unsafe-eval'")) {
  errors.push(
    "src-tauri/tauri.conf.json CSP script-src must include 'unsafe-eval'. Avatar Lab's validator compiles a schema with eval; without it the skin mounts empty (41b90e7).",
  );
}

const lib = read("src-tauri/src/lib.rs");
if (!lib.includes("set_background_color") || !lib.includes("Color(0, 0, 0, 0)")) {
  errors.push(
    "src-tauri/src/lib.rs must set the orb window clear color to Color(0, 0, 0, 0). An opaque clear color paints the transparent window black (41b90e7).",
  );
}

if (errors.length) {
  console.error(`Webview constraint drift (${errors.length}):`);
  for (const err of errors) console.error(`- ${err}`);
  process.exit(1);
}
console.log("webview constraints ok");
