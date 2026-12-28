/** Optional done/waiting chime (Web Audio) and OS notify invoke. Off by default. */

import { NOTIFY_STATES } from "./config.js";

const notifyStates = new Set(NOTIFY_STATES);

/** @type {{ sounds: boolean, notifyOn: Set<string>, primed: boolean }} */
const prefs = {
  sounds: false,
  notifyOn: new Set(),
  primed: false,
};

let audioCtx = null;
let audioUnlockBound = false;

function getAudioCtx() {
  if (audioCtx) return audioCtx;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  audioCtx = new Ctx();
  return audioCtx;
}

/** Browsers require a user gesture before AudioContext can play; bind once. */
export function unlockAudioOnGesture() {
  if (audioUnlockBound) return;
  audioUnlockBound = true;
  const resume = () => {
    const ctx = getAudioCtx();
    if (ctx?.state === "suspended") {
      const p = ctx.resume();
      if (p && typeof p.then === "function") p.catch(() => {});
    }
  };
  window.addEventListener("pointerdown", resume, { once: true, passive: true });
  window.addEventListener("keydown", resume, { once: true, passive: true });
}

/** Short two-tone beep — no canvas, no CSS filter. */
export function playChime() {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      const resume = ctx.resume();
      if (resume && typeof resume.then === "function") {
        resume.catch(() => {});
      }
    }
    const now = ctx.currentTime;
    const tone = (freq, start, dur, peak = 0.07) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    };
    tone(784, now, 0.11, 0.06);
    tone(1175, now + 0.09, 0.16, 0.05);
  } catch (_) {
    /* Web Audio unavailable — stay silent */
  }
}

export function setSoundsEnabled(enabled) {
  prefs.sounds = !!enabled;
  if (enabled) unlockAudioOnGesture();
}

export function setNotifyOn(states) {
  prefs.notifyOn = new Set(
    (Array.isArray(states) ? states : [])
      .map((s) => String(s))
      .filter((s) => notifyStates.has(s)),
  );
}

/** First real status apply only primes; later transitions may alert. */
export function markAlertsPrimed() {
  prefs.primed = true;
}

export function alertsPrimed() {
  return prefs.primed;
}

/**
 * Fire chime / native notify only on a real transition into done|waiting.
 * Compact/tucked does not suppress — that is when the cue is most useful.
 *
 * @param {string} prev
 * @param {string} next
 * @param {{ invoke?: (cmd: string, args?: object) => Promise<unknown> } | null} api
 */
export function onStateTransition(prev, next, api) {
  if (!prefs.primed) return;
  if (prev === next) return;
  if (!notifyStates.has(next)) return;

  if (prefs.sounds) playChime();

  if (prefs.notifyOn.has(next) && api?.invoke) {
    api.invoke("notify_status", { state: next }).catch(() => {});
  }
}

/** Browser preview helpers (`?sounds=1`). */
export function enablePreviewSounds() {
  prefs.sounds = true;
  prefs.primed = true;
  unlockAudioOnGesture();
}
