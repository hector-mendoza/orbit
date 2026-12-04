/* Orbit — desktop pet for Claude Code and Cursor agent status.
 *
 * Renders Bible Strong Avatar Lab characters (SVG) that follow the pointer.
 * Status I/O, confetti and window chrome stay here; the creature itself comes
 * from a skin's .avatar.json via @bible-strong/avatar-web.
 */

import { createAvatar } from "./vendor/avatar-web.js";
import {
  AVATAR_SIZE,
  AVATAR_SIZE_COMPACT,
  AVATAR_STATE,
  DEFAULT_SKIN,
  GRID_H,
  GRID_W,
  IDLE_AFTER_MS,
  POLL_MS,
  SCALE,
  STATES,
  VALID_STATES,
} from "./config.js";
import { celebrate, drawConfetti, stepConfetti } from "./confetti.js";
import { SKIN_ORDER, SKINS, skinLabel } from "./skins.js";

function avatarPixelSize() {
  const compact =
    document.documentElement.classList.contains("compact") ||
    window.OrbitDock?.isCompact?.();
  return compact ? AVATAR_SIZE_COMPACT : AVATAR_SIZE;
}

// ---------------------------------------------------------------- canvas setup

const host = document.getElementById("avatar-host");
const hud = document.getElementById("hud");
const hudState = document.getElementById("state");
const creature = document.getElementById("creature");
const dpr = Math.max(1, Math.round(window.devicePixelRatio || 1));
const cssW = GRID_W * SCALE;
const cssH = GRID_H * SCALE;

/** Lazily create the confetti canvas only while particles exist (macOS WKWebView). */
let confettiView = null;
let cctx = null;
function ensureConfettiCanvas() {
  if (confettiView) return;
  confettiView = document.createElement("canvas");
  confettiView.id = "confetti";
  confettiView.setAttribute("aria-hidden", "true");
  confettiView.width = cssW * dpr;
  confettiView.height = cssH * dpr;
  confettiView.style.width = `${cssW}px`;
  confettiView.style.height = `${cssH}px`;
  creature.appendChild(confettiView);
  cctx = confettiView.getContext("2d", { alpha: true });
  if (cctx) cctx.imageSmoothingEnabled = false;
}
function tearDownConfettiCanvas() {
  if (!confettiView) return;
  confettiView.remove();
  confettiView = null;
  cctx = null;
}

// ------------------------------------------------------------------ skin state

let skinName = DEFAULT_SKIN;
let avatar = null;
let avatarReady = null;
/** Last SVG size passed to createAvatar — skip remount when compact didn't change it. */
let mountedSize = 0;
const characterCache = new Map();

async function loadCharacter(name) {
  const skin = SKINS[name] ?? SKINS[DEFAULT_SKIN];
  if (characterCache.has(skin.file)) return characterCache.get(skin.file);
  const res = await fetch(skin.file);
  if (!res.ok) throw new Error(`Failed to load ${skin.file}: ${res.status}`);
  const character = await res.json();
  characterCache.set(skin.file, character);
  return character;
}

function reportUiDebug(extra = {}) {
  const svg = host?.querySelector("svg");
  const box = svg?.getBoundingClientRect();
  const payload = {
    ts: new Date().toISOString(),
    skin: skinName,
    state: currentState,
    hostChildren: host?.childElementCount ?? -1,
    hasSvg: !!svg,
    svgSize: box ? { w: box.width, h: box.height } : null,
    confettiMounted: !!confettiView,
    ...extra,
  };
  try {
    if (window.__TAURI__?.core?.invoke) {
      window.__TAURI__.core.invoke("write_ui_debug", { payload });
    }
  } catch (_) {
    /* ignore */
  }
  console.info("orbit-ui-debug", payload);
}

function mountFallbackPet(reason) {
  host.replaceChildren();
  const wrap = document.createElement("div");
  wrap.className = "orbit-avatar orbit-fallback";
  wrap.setAttribute("role", "img");
  wrap.setAttribute("aria-label", skinLabel(skinName));
  const px = avatarPixelSize();
  wrap.innerHTML = `<svg viewBox="-120 -120 240 240" width="${px}" height="${px}" aria-hidden="true">
    <circle cx="0" cy="0" r="100" fill="#3f5f8f" stroke="#2a4064" stroke-width="3"/>
    <ellipse cx="-28" cy="-8" rx="14" ry="22" fill="#f6f3ec"/>
    <ellipse cx="28" cy="-8" rx="14" ry="22" fill="#f6f3ec"/>
  </svg>`;
  host.appendChild(wrap);
  reportUiDebug({ fallback: true, reason: String(reason), size: px });
}

function mountAvatar(character, state) {
  if (avatar) {
    avatar.destroy();
    avatar = null;
  }
  host.replaceChildren();
  const size = avatarPixelSize();
  mountedSize = size;
  avatar = createAvatar(host, {
    character,
    state: AVATAR_STATE[state] ?? "idle",
    size,
    followPointer: true,
    ariaLabel: skinLabel(skinName),
    className: "orbit-avatar",
  });
  reportUiDebug({ mounted: true, hasAvatarApi: !!avatar, size });
}

/** Remount at compact/normal SVG size without changing skin or state. */
async function remountForSize() {
  if (avatar && mountedSize === avatarPixelSize()) return;
  try {
    const character = await loadCharacter(skinName);
    mountAvatar(character, currentState);
  } catch (err) {
    console.error("remountForSize failed", err);
    mountFallbackPet(err?.message || err);
  }
}

async function setSkin(name) {
  if (!SKINS[name]) return;
  if (name === skinName && avatar) return;
  skinName = name;
  try {
    const character = await loadCharacter(skinName);
    mountAvatar(character, currentState);
  } catch (err) {
    console.error("setSkin failed", err);
    mountFallbackPet(err?.message || err);
    flashHud("skin error");
  }
}

// ------------------------------------------------------------------ main frame

const particles = [];
const motionParticles = [];

let currentState = "idle";
let lastFrame = performance.now();
let hudFlashUntil = 0;
const prefersReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
let pointer = { x: cssW / 2, y: cssH / 2 };
let pointerVelocity = { x: 0, y: 0 };
let lastPointerTs = performance.now();
let motionEnergy = 0;
let motionTilt = { x: 0, y: 0 };
let glowRgb = { r: 168, g: 180, b: 200 };

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function hexToRgb(hex) {
  const value = String(hex || "").replace("#", "").trim();
  if (!/^[\da-fA-F]{6}$/.test(value)) return null;
  return {
    r: Number.parseInt(value.slice(0, 2), 16),
    g: Number.parseInt(value.slice(2, 4), 16),
    b: Number.parseInt(value.slice(4, 6), 16),
  };
}

function spawnMotionParticle() {
  if (prefersReducedMotion) return;
  if (currentState === "idle") return;
  if (motionParticles.length >= 18) return;
  const travel = Math.hypot(pointerVelocity.x, pointerVelocity.y);
  if (travel < 0.06) return;
  motionParticles.push({
    x: pointer.x / SCALE + (Math.random() - 0.5) * 4,
    y: pointer.y / SCALE + 6 + (Math.random() - 0.5) * 3,
    vx: -pointerVelocity.x * 0.35 + (Math.random() - 0.5) * 0.15,
    vy: -pointerVelocity.y * 0.25 + 0.08 + (Math.random() - 0.5) * 0.12,
    life: 260 + Math.random() * 240,
    ttl: 260 + Math.random() * 240,
    size: 0.8 + Math.random() * 1.4,
  });
}

function stepMotionParticles(dt) {
  for (let i = motionParticles.length - 1; i >= 0; i -= 1) {
    const p = motionParticles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.985;
    p.vy *= 0.984;
    if (p.life <= 0) motionParticles.splice(i, 1);
  }
}

function drawMotionParticles(ctx) {
  for (const p of motionParticles) {
    const t = clamp(p.life / p.ttl, 0, 1);
    const alpha = t * t * 0.6;
    const mix = 0.28 + t * 0.4;
    const r = Math.round(glowRgb.r * mix + 242 * (1 - mix));
    const g = Math.round(glowRgb.g * mix + 246 * (1 - mix));
    const b = Math.round(glowRgb.b * mix + 255 * (1 - mix));
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.65 + t * 0.85), 0, Math.PI * 2);
    ctx.fill();
  }
}

function syncMotionDecor() {
  root.style.setProperty("--motion-energy", motionEnergy.toFixed(3));
  root.style.setProperty("--tilt-x", `${motionTilt.x.toFixed(2)}deg`);
  root.style.setProperty("--tilt-y", `${motionTilt.y.toFixed(2)}deg`);
  root.style.setProperty("--chip-pop", String(currentState === "working" ? 1 : 0.86 + motionEnergy * 0.24));
}

function poke() {
  avatar?.poke("bounce");
}

function render(now) {
  const dt = Math.min(64, now - lastFrame);
  lastFrame = now;

  if (hudFlashUntil && now >= hudFlashUntil) {
    hudFlashUntil = 0;
    hud.dataset.flash = "0";
    syncHud();
  }

  motionEnergy = clamp(motionEnergy * Math.pow(0.985, dt / 16), 0, 1);
  pointerVelocity.x *= Math.pow(0.9, dt / 16);
  pointerVelocity.y *= Math.pow(0.9, dt / 16);
  stepMotionParticles(dt);

  if (!prefersReducedMotion) {
    motionTilt.x = motionTilt.x * Math.pow(0.86, dt / 16) + pointerVelocity.y * 0.85;
    motionTilt.y = motionTilt.y * Math.pow(0.86, dt / 16) + pointerVelocity.x * -1.05;
    motionTilt.x = clamp(motionTilt.x, -5.5, 5.5);
    motionTilt.y = clamp(motionTilt.y, -7.5, 7.5);
  } else {
    motionTilt.x = 0;
    motionTilt.y = 0;
  }
  syncMotionDecor();

  stepConfetti(particles, dt);
  if (particles.length || motionParticles.length) {
    ensureConfettiCanvas();
    if (cctx) {
      cctx.setTransform(SCALE * dpr, 0, 0, SCALE * dpr, 0, 0);
      cctx.clearRect(0, 0, GRID_W, GRID_H);
      drawMotionParticles(cctx);
      drawConfetti(cctx, particles);
      cctx.setTransform(1, 0, 0, 1, 0, 0);
    }
  } else {
    tearDownConfettiCanvas();
  }

  requestAnimationFrame(render);
}

// ------------------------------------------------------------------- status IO

const root = document.documentElement;

let newestTs = 0;
let lastEventKey = "";

/** HUD only labels an active working session — no project name, no token count. */
function syncHud(flashText) {
  if (flashText) {
    hud.hidden = false;
    hudState.textContent = flashText;
    hud.dataset.flash = "1";
    return;
  }
  if (currentState === "working") {
    hud.hidden = false;
    hudState.textContent = "working";
    hud.dataset.flash = "0";
    return;
  }
  hud.hidden = true;
  hudState.textContent = "";
  hud.dataset.flash = "0";
}

function applyState(state) {
  const next = VALID_STATES.has(state) ? state : "idle";
  const changed = next !== currentState;
  root.classList.remove(`state-${currentState}`);
  currentState = next;
  root.classList.add(`state-${currentState}`);
  const cfg = STATES[currentState] ?? STATES.idle;
  glowRgb = hexToRgb(cfg.glow) ?? glowRgb;
  root.style.setProperty("--glow-color", cfg.glow);
  root.style.setProperty("--glow-strength", String(cfg.strength));
  if (changed) avatar?.setState(AVATAR_STATE[currentState] ?? "idle");
  if (!hudFlashUntil || performance.now() >= hudFlashUntil) syncHud();
}

function flashHud(text, ms = 1600) {
  hudFlashUntil = performance.now() + ms;
  syncHud(text);
}

function ingest(payload) {
  const raw = payload && payload.status;
  const state = raw && raw.state;

  if (!raw || !VALID_STATES.has(state)) {
    applyState("idle");
    return;
  }

  const parsed = Date.parse(raw.timestamp);
  const ts = Number.isFinite(parsed) ? parsed : null;

  if (ts !== null && ts < newestTs) return;
  if (ts !== null) newestTs = ts;

  const ageMs =
    ts !== null
      ? Math.max(0, Date.now() - ts)
      : payload.age_secs != null
        ? payload.age_secs * 1000
        : Infinity;

  if (ageMs > IDLE_AFTER_MS) {
    applyState("idle");
    return;
  }

  const key = `${state}|${raw.timestamp}|${raw.session_id}`;
  if (state === "done" && key !== lastEventKey) {
    celebrate(particles, GRID_W / 2, GRID_H * 0.28);
    avatar?.poke("spin");
  }
  lastEventKey = key;

  applyState(state);
}

// ------------------------------------------------------------------- wiring up

const tauri = window.__TAURI__;

async function poll() {
  try {
    ingest(await tauri.core.invoke("read_status"));
  } catch (err) {
    console.error("read_status failed", err);
    applyState("idle");
  }
}

/**
 * Click-vs-drag. The window used to carry `data-tauri-drag-region`, but that starts a
 * native drag on mousedown and swallows the click event, so a click could never be
 * distinguished from a drag. Instead: watch how far the pointer travels while held, and
 * only hand off to the native drag once it passes a threshold.
 */
function wirePointer(onClick) {
  const stage = document.getElementById("stage");
  const DRAG_THRESHOLD = 4;
  let pressX = 0;
  let pressY = 0;
  let pressed = false;
  let dragging = false;

  stage.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    pressed = true;
    dragging = false;
    pressX = e.screenX;
    pressY = e.screenY;
  });

  window.addEventListener("mousemove", (e) => {
    if (!pressed || dragging) return;
    if (Math.hypot(e.screenX - pressX, e.screenY - pressY) > DRAG_THRESHOLD) {
      dragging = true;
      if (tauri) {
        window.OrbitDock?.notifyDragStarted?.();
        tauri.window.getCurrentWindow().startDragging();
      }
    }
  });

  window.addEventListener("mouseup", () => {
    if (pressed && !dragging) onClick();
    pressed = false;
  });
}

const previewParams = tauri ? null : new URLSearchParams(location.search);
if (!tauri) {
  const pinnedSkin = previewParams.get("skin");
  if (pinnedSkin && SKINS[pinnedSkin]) skinName = pinnedSkin;
  // Browser preview: ?compact=1 shrinks the pet the same way as the tray toggle.
  if (previewParams.get("compact") === "1") {
    document.documentElement.classList.add("compact");
  }
}

window.addEventListener("orbit-compact", () => {
  avatarReady = remountForSize();
});

window.addEventListener("mousemove", (e) => {
  const now = performance.now();
  const dt = Math.max(8, now - lastPointerTs);
  lastPointerTs = now;
  const dx = e.clientX - pointer.x;
  const dy = e.clientY - pointer.y;
  pointer = { x: e.clientX, y: e.clientY };
  pointerVelocity.x = clamp((dx / dt) * 0.25 + pointerVelocity.x * 0.3, -4, 4);
  pointerVelocity.y = clamp((dy / dt) * 0.25 + pointerVelocity.y * 0.3, -4, 4);
  const speed = Math.hypot(dx, dy) / dt;
  if (speed > 0.035) {
    motionEnergy = clamp(motionEnergy + speed * 0.16, 0, 1);
    if (Math.random() < 0.5) spawnMotionParticle();
  }
});

applyState("idle");

avatarReady = (async () => {
  try {
    const character = await loadCharacter(skinName);
    mountAvatar(character, currentState);
    syncHud();
  } catch (err) {
    console.error("avatar mount failed", err);
    mountFallbackPet(err?.message || err);
    flashHud("skin error");
  }
})();

if (tauri) {
  document.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    const next = SKIN_ORDER[(SKIN_ORDER.indexOf(skinName) + 1) % SKIN_ORDER.length];
    tauri.core.invoke("set_skin", { name: next });
  });

  wirePointer(async () => {
    const handled = window.OrbitDock?.handleDockClick(() => false);
    if (handled) {
      poke();
      return;
    }
    poke();
    try {
      const opened = await tauri.core.invoke("open_project");
      flashHud(`opening ${opened}`);
    } catch (err) {
      console.error("open_project failed", err);
      flashHud("no project");
    }
  });

  window.OrbitDock?.initDock();

  tauri.event.listen("skin-changed", (e) => {
    avatarReady = setSkin(e.payload);
  });
  tauri.core
    .invoke("get_skin")
    .then((name) => {
      avatarReady = setSkin(name);
    })
    .catch(() => {});

  poll();
  setInterval(poll, POLL_MS);
} else {
  document.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    avatarReady = setSkin(SKIN_ORDER[(SKIN_ORDER.indexOf(skinName) + 1) % SKIN_ORDER.length]);
  });
  wirePointer(poke);

  const pinned = previewParams.get("state");
  const fake = (s, i) =>
    ingest({
      status: {
        state: s,
        project: "orbit",
        timestamp: new Date().toISOString(),
        session_id: `demo-${i}`,
      },
    });

  avatarReady.then(() => {
    if (pinned && VALID_STATES.has(pinned)) {
      fake(pinned, 0);
      if (pinned === "done") setInterval(() => fake(pinned, Math.random()), 2600);
    } else {
      const order = ["working", "waiting", "done", "idle"];
      let i = 0;
      const tick = () => fake(order[i++ % order.length], i);
      tick();
      setInterval(tick, 3500);
    }
  });
}

requestAnimationFrame(render);
