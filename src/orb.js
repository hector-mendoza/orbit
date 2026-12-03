/* Orbit — desktop pet for Claude Code and Cursor agent status.
 *
 * Renders Bible Strong Avatar Lab characters (SVG) that follow the pointer.
 * Status I/O, confetti and window chrome stay here; the creature itself comes
 * from a skin's .avatar.json via @bible-strong/avatar-web.
 */

import { createAvatar } from "./vendor/avatar-web.js";
import {
  AVATAR_SIZE,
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

// ---------------------------------------------------------------- canvas setup

const host = document.getElementById("avatar-host");
const hud = document.getElementById("hud");
const hudState = document.getElementById("state");
const confettiView = document.getElementById("confetti");
const dpr = Math.max(1, Math.round(window.devicePixelRatio || 1));
const cssW = GRID_W * SCALE;
const cssH = GRID_H * SCALE;
confettiView.style.width = `${cssW}px`;
confettiView.style.height = `${cssH}px`;
confettiView.width = cssW * dpr;
confettiView.height = cssH * dpr;
// Explicit alpha: macOS WKWebView otherwise composites the overlay as opaque black.
const cctx = confettiView.getContext("2d", { alpha: true });
cctx.imageSmoothingEnabled = false;
confettiView.hidden = true;

// ------------------------------------------------------------------ skin state

let skinName = DEFAULT_SKIN;
let avatar = null;
let avatarReady = null;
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

function mountAvatar(character, state) {
  if (avatar) {
    avatar.destroy();
    avatar = null;
  }
  host.replaceChildren();
  avatar = createAvatar(host, {
    character,
    state: AVATAR_STATE[state] ?? "idle",
    size: AVATAR_SIZE,
    followPointer: true,
    ariaLabel: skinLabel(skinName),
    className: "orbit-avatar",
  });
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
    flashHud("skin error");
  }
}

// ------------------------------------------------------------------ main frame

const particles = [];

let currentState = "idle";
let lastFrame = performance.now();
let hudFlashUntil = 0;

function poke() {
  avatar?.poke("bounce");
}

function render(now) {
  const dt = Math.min(64, now - lastFrame);
  lastFrame = now;

  if (hudFlashUntil && now >= hudFlashUntil) {
    hudFlashUntil = 0;
    syncHud();
  }

  stepConfetti(particles, dt);
  // Hide the canvas when idle — a full-size transparent canvas still paints black
  // over the Avatar Lab SVG in Tauri's macOS WKWebView.
  confettiView.hidden = particles.length === 0;
  if (particles.length) {
    cctx.setTransform(SCALE * dpr, 0, 0, SCALE * dpr, 0, 0);
    cctx.clearRect(0, 0, GRID_W, GRID_H);
    drawConfetti(cctx, particles);
    cctx.setTransform(1, 0, 0, 1, 0, 0);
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
    return;
  }
  if (currentState === "working") {
    hud.hidden = false;
    hudState.textContent = "working";
    return;
  }
  hud.hidden = true;
  hudState.textContent = "";
}

function applyState(state) {
  const next = VALID_STATES.has(state) ? state : "idle";
  const changed = next !== currentState;
  currentState = next;
  const cfg = STATES[currentState] ?? STATES.idle;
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
}

applyState("idle");

avatarReady = (async () => {
  try {
    const character = await loadCharacter(skinName);
    mountAvatar(character, currentState);
    syncHud();
  } catch (err) {
    console.error("avatar mount failed", err);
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
