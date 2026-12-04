/** Light easter eggs — triple-click face blink, drag sparkles. No unlocks. */

import { sparkleBurst } from "./confetti.js";

/** Wait this long before opening Look studio so a triple-click can cancel it. */
const STUDIO_DELAY_MS = 280;
/** Clicks within this window count toward a triple. */
const TRIPLE_WINDOW_MS = 450;
const DRAG_FLOURISH_PX = 20;

/**
 * Defers single-click actions so triple-click can win without opening Look studio.
 * @param {{ onSingle: () => void, onTriple: () => void }} handlers
 */
export function createPetClickScheduler({ onSingle, onTriple }) {
  let clicks = 0;
  let resetTimer = 0;
  let studioTimer = 0;

  return function schedulePetClick() {
    clicks += 1;
    if (resetTimer) window.clearTimeout(resetTimer);
    if (studioTimer) window.clearTimeout(studioTimer);

    resetTimer = window.setTimeout(() => {
      resetTimer = 0;
      clicks = 0;
    }, TRIPLE_WINDOW_MS);

    if (clicks >= 3) {
      window.clearTimeout(resetTimer);
      resetTimer = 0;
      if (studioTimer) window.clearTimeout(studioTimer);
      studioTimer = 0;
      clicks = 0;
      onTriple();
      return;
    }

    studioTimer = window.setTimeout(() => {
      studioTimer = 0;
      if (clicks < 1 || clicks >= 3) return;
      if (resetTimer) window.clearTimeout(resetTimer);
      resetTimer = 0;
      clicks = 0;
      onSingle();
    }, STUDIO_DELAY_MS);
  };
}

/**
 * Brief silly blink via avatar face API, or a CSS squash on the host.
 * @param {() => import('./vendor/avatar-web.js').AvatarController | null} getAvatar
 * @param {HTMLElement | null} host
 */
export function sillyFaceBlink(getAvatar, host) {
  const av = getAvatar();
  if (av) {
    av.setFace("squinted");
    av.poke("nod");
    window.setTimeout(() => {
      try {
        av.setFace(null);
      } catch {
        /* avatar may have been destroyed */
      }
    }, 520);
    return;
  }
  if (!host) return;
  host.classList.remove("orbit-silly-blink");
  void host.offsetWidth;
  host.classList.add("orbit-silly-blink");
  window.setTimeout(() => host.classList.remove("orbit-silly-blink"), 520);
}

/**
 * Click-vs-drag wiring with a drag sparkle flourish (mouseup in browser; drag-start in Tauri).
 * @param {{
 *   stage: HTMLElement,
 *   hud: HTMLElement | null,
 *   tauri: typeof window.__TAURI__ | null | undefined,
 *   onClick: () => void,
 *   particles: unknown[],
 *   getSparkleCenter: () => { cx: number, cy: number },
 * }} opts
 */
export function wirePetPointer({
  stage,
  hud,
  tauri,
  onClick,
  particles,
  getSparkleCenter,
}) {
  const DRAG_THRESHOLD = 4;
  let pressX = 0;
  let pressY = 0;
  let pressed = false;
  let dragging = false;
  let maxDrag = 0;

  stage.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    if (hud && !hud.hidden && hud.contains(e.target)) return;
    pressed = true;
    dragging = false;
    maxDrag = 0;
    pressX = e.screenX;
    pressY = e.screenY;
  });

  window.addEventListener("mousemove", (e) => {
    if (!pressed) return;
    const dist = Math.hypot(e.screenX - pressX, e.screenY - pressY);
    if (dist > maxDrag) maxDrag = dist;
    if (!pressed || dragging) return;
    if (dist > DRAG_THRESHOLD) {
      dragging = true;
      if (tauri) {
        const { cx, cy } = getSparkleCenter();
        sparkleBurst(particles, cx, cy);
        window.OrbitDock?.notifyDragStarted?.();
        tauri.window.getCurrentWindow().startDragging();
        pressed = false;
        dragging = false;
        maxDrag = 0;
      }
    }
  });

  window.addEventListener("mouseup", () => {
    if (!tauri && pressed && dragging && maxDrag >= DRAG_FLOURISH_PX) {
      const { cx, cy } = getSparkleCenter();
      sparkleBurst(particles, cx, cy);
    }
    if (pressed && !dragging) onClick();
    pressed = false;
    dragging = false;
    maxDrag = 0;
  });
}