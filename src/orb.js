/* Orbit — desktop pet for Claude Code and Cursor agent status.
 *
 * Renders Bible Strong Avatar Lab characters (SVG) that follow the pointer.
 * Status I/O, confetti and window chrome stay here; the creature itself comes
 * from a skin's .avatar.json via @bible-strong/avatar-web.
 */

import { createAvatar } from "./vendor/avatar-web.js";
import {
  AVATAR_LONG_WORKING_MS,
  AVATAR_SIZE,
  AVATAR_SIZE_COMPACT,
  AVATAR_SPIN_CHANCE,
  AVATAR_STATE,
  AVATAR_SETTLE_AFTER_MS,
  AVATAR_VARIETY_MS,
  CHIP_STATES,
  DEFAULT_SKIN,
  GRID_H,
  GRID_W,
  IDLE_AFTER_MS,
  POLL_MS,
  SCALE,
  STATE_ORDER,
  STATES,
  VALID_STATES,
} from "./config.js";
import {
  alertsPrimed,
  enablePreviewSounds,
  markAlertsPrimed,
  onStateTransition,
  setNotifyOn,
  setSoundsEnabled,
  unlockAudioOnGesture,
} from "./alerts.js";
import { celebrate, drawConfetti, stepConfetti, trail } from "./confetti.js";
import { createColorStudio } from "./color-studio.js";
import { loadColorOverrides } from "./color-store.js";
import { PALETTE_ROLES, applyPalette, normalizeHex } from "./palette.js";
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
/** @type {Record<string, Record<string, string>>} */
let colorOverrides = {};
let avatar = null;
let avatarReady = null;
/** Last SVG size passed to createAvatar — skip remount when compact didn't change it. */
let mountedSize = 0;
const characterCache = new Map();
const avatarStateCycle = Object.create(null);
/** When the current Orbit status was entered — gates long-working `searching`. */
let statusEnteredAt = 0;
let varietyTimer = null;
/** Last Lab catalogue state successfully applied (preview / debug). */
let currentLabState = null;
/** One-shot: force `searching` the first time long-working variety unlocks. */
let longWorkingSearchApplied = false;

/** Lab candidates for this Orbit status, optionally gated for long working. */
function candidatesFor(orbitState) {
  const raw = AVATAR_STATE[orbitState] ?? ["idle"];
  const list = Array.isArray(raw) ? raw : [raw];
  if (!list.length) return ["idle"];
  if (orbitState !== "working") return list;
  // Keep short working on the core poses; unlock searching after a long stretch
  // (or once the one-shot unlock tick has already landed on it).
  if (
    !longWorkingSearchApplied &&
    performance.now() - statusEnteredAt < AVATAR_LONG_WORKING_MS
  ) {
    const short = list.filter((name) => name !== "searching");
    return short.length ? short : list;
  }
  return list;
}

/**
 * Pick a Lab state name for createAvatar / setState.
 * Walks the candidate list when a name is unknown (`setState` → false).
 */
function pickAvatarState(orbitState, advance = true) {
  const list = candidatesFor(orbitState);
  const idx = avatarStateCycle[orbitState] ?? 0;
  const begin = idx % list.length;
  if (advance) avatarStateCycle[orbitState] = idx + 1;
  return list[begin] ?? "idle";
}

/** Apply a Lab pose, falling back through candidates if the skin/catalogue rejects one. */
function applyLabState(orbitState, { advance = true } = {}) {
  // Skip (and do not advance the cycle) until createAvatar has produced a controller —
  // mirrors the old `avatar?.setState(pick…)` short-circuit on first paint.
  if (!avatar) return null;
  const list = candidatesFor(orbitState);
  const idx = avatarStateCycle[orbitState] ?? 0;
  const begin = idx % list.length;
  for (let i = 0; i < list.length; i++) {
    const name = list[(begin + i) % list.length];
    if (avatar.setState(name)) {
      if (advance) avatarStateCycle[orbitState] = idx + i + 1;
      currentLabState = name;
      return name;
    }
  }
  if (advance) avatarStateCycle[orbitState] = idx + 1;
  avatar.setState("idle");
  currentLabState = "idle";
  return "idle";
}

function settleAfterMsFor(state) {
  return AVATAR_SETTLE_AFTER_MS[state] ?? 0;
}

function varietyMsFor(state) {
  return AVATAR_VARIETY_MS[state] ?? 0;
}

function clearVarietyTimer() {
  if (varietyTimer != null) {
    clearTimeout(varietyTimer);
    varietyTimer = null;
  }
}

/**
 * Rotate Lab poses while Orbit status stays put (idle + long working).
 * Respects prefers-reduced-motion and re-applies settle timers after each tick.
 */
function scheduleVariety() {
  clearVarietyTimer();
  if (prefersReducedMotion || !avatar) return;
  const interval = varietyMsFor(currentState);
  if (!interval) return;

  let delay = interval;
  if (currentState === "working") {
    const untilLong = AVATAR_LONG_WORKING_MS - (performance.now() - statusEnteredAt);
    if (untilLong > 0) delay = Math.max(interval, untilLong);
  }

  varietyTimer = setTimeout(() => {
    varietyTimer = null;
    if (prefersReducedMotion || !avatar) return;
    if (!varietyMsFor(currentState)) return;

    // First working variety tick is already delayed until AVATAR_LONG_WORKING_MS, so
    // treat it as the searching unlock (avoid a ms-level race on the elapsed check).
    const longWorkingUnlock =
      currentState === "working" && !longWorkingSearchApplied;
    if (longWorkingUnlock) {
      longWorkingSearchApplied = true;
      // Bypass candidatesFor gating — elapsed may be a few ms shy of LONG_WORKING_MS.
      if (avatar.setState("searching")) {
        currentLabState = "searching";
        const full = AVATAR_STATE.working ?? [];
        const si = full.indexOf("searching");
        if (si >= 0) avatarStateCycle.working = si + 1;
      } else {
        applyLabState(currentState, { advance: true });
      }
    } else {
      applyLabState(currentState, { advance: true });
    }

    avatar.setSettleAfterMs(settleAfterMsFor(currentState));
    scheduleVariety();
  }, delay);
}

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

/** Catalogue palette plus this skin's saved overrides. Never mutates the cached file. */
function paintCharacter(name, character) {
  const skin = SKINS[name] ?? SKINS[DEFAULT_SKIN];
  return applyPalette(character, skin?.palette, colorOverrides[name]);
}

function mountAvatar(character, state) {
  clearVarietyTimer();
  if (avatar) {
    avatar.destroy();
    avatar = null;
  }
  host.replaceChildren();
  const size = avatarPixelSize();
  mountedSize = size;
  const initialLab = pickAvatarState(state, false);
  avatar = createAvatar(host, {
    character,
    state: initialLab,
    size,
    followPointer: true,
    ariaLabel: skinLabel(skinName),
    className: "orbit-avatar",
  });
  currentLabState = initialLab;
  // Re-apply via setState so unknown catalogue names fall back without remounting.
  applyLabState(state, { advance: false });
  // First mount for this Orbit status: point the cycle past the opening pose so
  // in-status variety does not re-play sleeping/working on the first tick.
  if (!(state in avatarStateCycle)) avatarStateCycle[state] = 1;
  avatar.setSettleAfterMs(settleAfterMsFor(state));
  scheduleVariety();
  reportUiDebug({ mounted: true, hasAvatarApi: !!avatar, size, lab: currentLabState });
}

/** Remount at compact/normal SVG size without changing skin or state. */
async function remountForSize() {
  if (avatar && mountedSize === avatarPixelSize()) return;
  try {
    const character = await loadCharacter(skinName);
    mountAvatar(paintCharacter(skinName, character), currentState);
  } catch (err) {
    console.error("remountForSize failed", err);
    mountFallbackPet(err?.message || err);
  }
}

async function setSkin(name) {
  if (!SKINS[name]) return;
  if (name === skinName && avatar) return;
  skinName = name;
  colorStudio.syncSkin();
  try {
    const character = await loadCharacter(skinName);
    mountAvatar(paintCharacter(skinName, character), currentState);
  } catch (err) {
    console.error("setSkin failed", err);
    mountFallbackPet(err?.message || err);
    flashHud("skin error");
  }
}

// ------------------------------------------------------------------ main frame

const particles = [];

let currentState = "idle";
let lastFrame = performance.now();
let hudFlashUntil = 0;
const prefersReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
let lastPointer = { x: cssW / 2, y: cssH / 2 };
let pointerVelocity = { x: 0, y: 0 };
let lastPointerTs = performance.now();
let motionEnergy = 0;
let motionTilt = { x: 0, y: 0 };

function spawnMotionSpark() {
  if (prefersReducedMotion || currentState === "idle") return;
  trail(particles, pointerVelocity.x, pointerVelocity.y);
}

function syncMotionDecor() {
  root.style.setProperty("--motion-energy", motionEnergy.toFixed(3));
  root.style.setProperty("--tilt-x", `${motionTilt.x.toFixed(2)}deg`);
  root.style.setProperty("--tilt-y", `${motionTilt.y.toFixed(2)}deg`);
  const chipActive = CHIP_STATES.has(currentState);
  root.style.setProperty(
    "--chip-pop",
    String(chipActive ? 1 : 0.86 + motionEnergy * 0.24),
  );
}

function poke() {
  avatar?.poke("bounce");
}

function transitionGesture(prevState, nextState) {
  if (!avatar || prevState === nextState || prefersReducedMotion) return;
  // Rare spin flourish on non-done transitions (done already spins via celebrate).
  const rareSpin = nextState !== "done" && Math.random() < AVATAR_SPIN_CHANCE;
  if (
    (prevState === "idle" || prevState === "waiting" || prevState === "blocked") &&
    nextState === "working"
  ) {
    avatar.poke(rareSpin ? "spin" : "nod");
    return;
  }
  if (prevState === "working" && (nextState === "waiting" || nextState === "blocked")) {
    avatar.poke(rareSpin ? "spin" : "bounce");
    return;
  }
  if (nextState === "failed") {
    avatar.poke(rareSpin ? "spin" : "bounce");
    return;
  }
  if (prevState === "done" && nextState === "idle") {
    avatar.poke(rareSpin ? "spin" : "bounce");
    return;
  }
  if (rareSpin) avatar.poke("spin");
}

function render(now) {
  const dt = Math.min(64, now - lastFrame);
  lastFrame = now;

  if (hudFlashUntil && now >= hudFlashUntil) {
    hudFlashUntil = 0;
    hud.dataset.flash = "0";
    syncHud();
  }

  motionEnergy = Math.min(1, Math.max(0, motionEnergy * Math.pow(0.985, dt / 16)));
  pointerVelocity.x *= Math.pow(0.9, dt / 16);
  pointerVelocity.y *= Math.pow(0.9, dt / 16);

  if (!prefersReducedMotion) {
    motionTilt.x = motionTilt.x * Math.pow(0.86, dt / 16) + pointerVelocity.y * 0.85;
    motionTilt.y = motionTilt.y * Math.pow(0.86, dt / 16) + pointerVelocity.x * -1.05;
    motionTilt.x = Math.min(5.5, Math.max(-5.5, motionTilt.x));
    motionTilt.y = Math.min(7.5, Math.max(-7.5, motionTilt.y));
  } else {
    motionTilt.x = 0;
    motionTilt.y = 0;
  }
  syncMotionDecor();

  stepConfetti(particles, dt);
  if (particles.length) {
    ensureConfettiCanvas();
    if (cctx) {
      cctx.setTransform(SCALE * dpr, 0, 0, SCALE * dpr, 0, 0);
      cctx.clearRect(0, 0, GRID_W, GRID_H);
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
/** Last winning agent source (`claude-code` / `cursor` / `codex`) seen by ingest — drives the glyph flash. */
let lastSourceId = "";

const SOURCE_FLASH_MS = 1500;
const AGENT_SOURCES = new Set(["claude-code", "cursor", "codex"]);

function sourceGlyph(id) {
  if (id === "claude-code") return "C";
  if (id === "cursor") return "⌘";
  if (id === "codex") return "X";
  return "";
}

/**
 * When the freshest merge flips between known agent sources, flash a one-glyph label
 * on the text chip (~1.5s). First paint and unknown sources stay quiet.
 */
function maybeFlashSource(nextRaw) {
  // Ids arrive canonical from the merge (`normalize_source_id` in Rust).
  const next = nextRaw == null ? "" : String(nextRaw).trim();
  if (!AGENT_SOURCES.has(next)) {
    if (next) lastSourceId = next;
    return;
  }
  const prev = lastSourceId;
  lastSourceId = next;
  if (!prev || prev === next || !AGENT_SOURCES.has(prev)) return;
  const glyph = sourceGlyph(next);
  if (glyph) flashHud(glyph, SOURCE_FLASH_MS);
}

/** HUD chip for working / waiting / blocked / failed — no project name, no tokens. */
function syncHud(flashText) {
  if (flashText) {
    hud.hidden = false;
    hudState.textContent = flashText;
    hud.dataset.flash = "1";
    hud.dataset.sourceFlash =
      flashText === "C" || flashText === "⌘" || flashText === "X" ? "1" : "0";
    return;
  }
  hud.dataset.sourceFlash = "0";
  if (CHIP_STATES.has(currentState)) {
    hud.hidden = false;
    hudState.textContent = currentState;
    hud.dataset.flash = "0";
    return;
  }
  hud.hidden = true;
  hudState.textContent = "";
  hud.dataset.flash = "0";
}

function applyState(state) {
  const prev = currentState;
  const next = VALID_STATES.has(state) ? state : "idle";
  const changed = next !== currentState;
  root.classList.remove(`state-${currentState}`);
  currentState = next;
  root.classList.add(`state-${currentState}`);
  const cfg = STATES[currentState] ?? STATES.idle;
  root.style.setProperty("--glow-color", cfg.glow);
  if (changed) {
    statusEnteredAt = performance.now();
    longWorkingSearchApplied = false;
    applyLabState(currentState, { advance: true });
    avatar?.setSettleAfterMs(settleAfterMsFor(currentState));
    transitionGesture(prev, currentState);
    scheduleVariety();
    // Chime / OS notify only after the first ingest primes (skip startup paint).
    onStateTransition(prev, currentState, invokeApi);
  }
  if (!hudFlashUntil || performance.now() >= hudFlashUntil) syncHud();
}

function flashHud(text, ms = 1600) {
  hudFlashUntil = performance.now() + ms;
  syncHud(text);
}

function ingest(payload) {
  const raw = payload && payload.status;
  const state = raw && raw.state;

  const primeAlerts = () => {
    // First apply only primes — never chime/notify on launch or the initial poll.
    if (!alertsPrimed()) markAlertsPrimed();
  };

  if (!raw || !VALID_STATES.has(state)) {
    applyState("idle");
    primeAlerts();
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
    primeAlerts();
    return;
  }

  const key = `${state}|${raw.timestamp}|${raw.session_id}`;
  if (state === "done" && key !== lastEventKey) {
    celebrate(particles, GRID_W / 2, GRID_H * 0.28);
    avatar?.poke("spin");
  }
  lastEventKey = key;

  applyState(state);
  maybeFlashSource(raw.source);
  primeAlerts();
}

// ------------------------------------------------------------------- wiring up

const tauri = window.__TAURI__;
/** Thin invoke wrapper so alerts.js stays free of Tauri globals. */
const invokeApi = tauri
  ? {
      invoke: (cmd, args) => tauri.core.invoke(cmd, args),
    }
  : null;

async function loadAlertPrefs() {
  if (!tauri) return;
  try {
    const [sounds, notifyOn] = await Promise.all([
      tauri.core.invoke("get_sounds"),
      tauri.core.invoke("get_notify_on"),
    ]);
    setSoundsEnabled(!!sounds);
    setNotifyOn(notifyOn);
  } catch (err) {
    console.error("alert prefs failed", err);
  }
}

async function poll() {
  try {
    ingest(await tauri.core.invoke("read_status"));
  } catch (err) {
    console.error("read_status failed", err);
    applyState("idle");
    if (!alertsPrimed()) markAlertsPrimed();
  }
}

/**
 * Click-vs-drag. The window used to carry `data-tauri-drag-region`, but that starts a
 * native drag on mousedown and swallows the click event, so a click could never be
 * distinguished from a drag. Instead: watch how far the pointer travels while held, and
 * only hand off to the native drag once it passes a threshold.
 *
 * `onClick` receives `{ altKey }` from the press so Alt-click can run extras without
 * changing the primary open-project path.
 */
function wirePointer(onClick) {
  const stage = document.getElementById("stage");
  const DRAG_THRESHOLD = 4;
  let pressX = 0;
  let pressY = 0;
  let pressed = false;
  let dragging = false;
  let altKey = false;

  stage.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    pressed = true;
    dragging = false;
    altKey = e.altKey;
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
    if (pressed && !dragging) onClick({ altKey });
    pressed = false;
    altKey = false;
  });
}

const invoke = tauri?.core?.invoke ? tauri.core.invoke.bind(tauri.core) : null;

const colorStudio = createColorStudio({
  attachTo: document.body,
  invoke,
  getSkin: () => skinName,
  getOverrides: () => colorOverrides[skinName] ?? {},
  onPreview: (next) => {
    const copy = { ...colorOverrides };
    if (!next || !Object.keys(next).length) delete copy[skinName];
    else copy[skinName] = next;
    colorOverrides = copy;
    void remountPainted();
  },
});

let paintToken = 0;
async function remountPainted() {
  const token = ++paintToken;
  const name = skinName;
  try {
    const raw = await loadCharacter(name);
    if (token !== paintToken || name !== skinName) return;
    mountAvatar(paintCharacter(name, raw), currentState);
  } catch (err) {
    console.error("recolor failed", err);
  }
}

/** Preview-only: ?primary=#ff00aa (hash optional) paints the pinned skin for a screenshot. */
function applyPreviewColorParams() {
  if (tauri || !previewParams) return;
  const next = { ...(colorOverrides[skinName] ?? {}) };
  let changed = false;
  for (const role of PALETTE_ROLES) {
    const raw = previewParams.get(role);
    if (!raw) continue;
    const hex = normalizeHex(raw.startsWith("#") ? raw : `#${raw}`);
    if (!hex) continue;
    next[role] = hex;
    changed = true;
  }
  if (!changed) return;
  colorOverrides = { ...colorOverrides, [skinName]: next };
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
  const dx = e.clientX - lastPointer.x;
  const dy = e.clientY - lastPointer.y;
  lastPointer = { x: e.clientX, y: e.clientY };
  pointerVelocity.x = Math.min(4, Math.max(-4, (dx / dt) * 0.25 + pointerVelocity.x * 0.3));
  pointerVelocity.y = Math.min(4, Math.max(-4, (dy / dt) * 0.25 + pointerVelocity.y * 0.3));
  const speed = Math.hypot(dx, dy) / dt;
  if (speed > 0.035) {
    motionEnergy = Math.min(1, Math.max(0, motionEnergy + speed * 0.16));
    if (Math.random() < 0.5) spawnMotionSpark();
  }
});

applyState("idle");

const colorsReady = loadColorOverrides(invoke).then((map) => {
  colorOverrides = map;
  applyPreviewColorParams();
});

function studioTookClick() {
  if (!colorStudio.isOpen()) return false;
  colorStudio.close();
  return true;
}

avatarReady = (async () => {
  try {
    await colorsReady;
    // Apply the saved skin before the first mount so a late get_skin cannot
    // paint the default look over a recolor that already loaded.
    if (tauri) {
      try {
        const saved = await tauri.core.invoke("get_skin");
        if (SKINS[saved]) skinName = saved;
      } catch {
        /* keep the default skin */
      }
    }
    const character = await loadCharacter(skinName);
    mountAvatar(paintCharacter(skinName, character), currentState);
    syncHud();
    if (!tauri && previewParams.get("studio") === "1") colorStudio.open();
  } catch (err) {
    console.error("avatar mount failed", err);
    mountFallbackPet(err?.message || err);
    flashHud("skin error");
  }
})();

if (tauri) {
  document.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (e.target instanceof Element && e.target.closest("#color-studio")) return;
    const next = SKIN_ORDER[(SKIN_ORDER.indexOf(skinName) + 1) % SKIN_ORDER.length];
    tauri.core.invoke("set_skin", { name: next });
  });

  wirePointer(async ({ altKey }) => {
    if (studioTookClick()) return;
    const handled = window.OrbitDock?.handleDockClick(() => false);
    if (handled) {
      poke();
      return;
    }
    // Alt-click: poke only — primary click stays open-project.
    if (altKey) {
      poke();
      flashHud("poke");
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

  tauri.event.listen("open-color-studio", () => {
    colorStudio.toggle();
  });
  tauri.event.listen("skin-changed", (e) => {
    avatarReady = setSkin(e.payload);
  });
  tauri.event.listen("flash-hud", (e) => {
    flashHud(String(e.payload ?? ""));
  });
  tauri.event.listen("poke-avatar", () => {
    poke();
    flashHud("poke");
  });
  tauri.event.listen("sounds-changed", (e) => {
    setSoundsEnabled(!!e.payload);
  });
  tauri.event.listen("notify-on-changed", (e) => {
    setNotifyOn(e.payload);
  });

  loadAlertPrefs().then(() => {
    poll();
    setInterval(poll, POLL_MS);
  });
} else {
  // Preview-only probe for A/B (idle variety, Lab fallbacks) — not used by the Tauri shell.
  window.__orbitDebug = {
    getOrbitState: () => currentState,
    getLabState: () => currentLabState,
    getCycle: () => ({ ...avatarStateCycle }),
    getSkin: () => skinName,
  };

  document.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (e.target instanceof Element && e.target.closest("#color-studio")) return;
    avatarReady = setSkin(SKIN_ORDER[(SKIN_ORDER.indexOf(skinName) + 1) % SKIN_ORDER.length]);
  });
  wirePointer(({ altKey }) => {
    if (studioTookClick()) return;
    poke();
    if (altKey) flashHud("poke");
  });

  const pinned = previewParams.get("state");
  // Preview query only. Real ids are canonicalized in Rust before they reach ingest.
  const pinnedFlashSource = (previewParams.get("flashSource") || "").trim().toLowerCase();
  // `?sounds=1` exercises the Web Audio chime while cycling states in preview.
  if (previewParams.get("sounds") === "1") {
    enablePreviewSounds();
    unlockAudioOnGesture();
  }
  const sources = ["claude-code", "cursor", "codex"];
  const fake = (s, i, source = sources[i % sources.length]) =>
    ingest({
      status: {
        state: s,
        source,
        project: "orbit",
        timestamp: new Date().toISOString(),
        session_id: `demo-${i}`,
      },
    });

  avatarReady.then(() => {
    if (pinned && VALID_STATES.has(pinned)) {
      // ?flashSource=cursor|claude-code|codex — hold a source glyph for screenshots / QA.
      if (AGENT_SOURCES.has(pinnedFlashSource)) {
        lastSourceId =
          pinnedFlashSource === "cursor" ? "claude-code" : "cursor";
        fake(pinned, 0, pinnedFlashSource);
        const glyph = sourceGlyph(pinnedFlashSource);
        // Keep the glyph up long enough that Playwright screenshot latency still catches it.
        if (glyph) flashHud(glyph, 60_000);
        return;
      }
      let i = 0;
      const tick = () => fake(pinned, i++);
      tick();
      // Alternate known sources so the source glyph flash is visible while pinned.
      setInterval(tick, pinned === "done" ? 2600 : 3200);
    } else {
      let i = 0;
      const tick = () => fake(STATE_ORDER[i % STATE_ORDER.length], i++);
      tick();
      setInterval(tick, 3500);
    }
  });
}

requestAnimationFrame(render);
