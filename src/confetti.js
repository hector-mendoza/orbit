/* Pixel confetti overlay for the done celebration. */

import { GRID_H, GRID_W } from "./config.js";

const CONFETTI_COLORS = ["#5ed69a", "#7aa2f7", "#f0a63c", "#f2778f", "#e7d55f", "#fffdf8"];

/** Motion sparkles share this list with the celebration, capped on their own. */
const TRAIL_CAP = 18;

function spawn(list, spec) {
  const bit = {
    x: spec.x,
    y: spec.y,
    vx: spec.vx,
    vy: spec.vy,
    gravity: spec.gravity,
    life: spec.life ?? 1,
    decay: spec.decay,
    color: spec.color,
    phase: Math.random() * Math.PI * 2,
    spin: spec.spin,
  };
  if (spec.trail) bit.trail = true;
  list.push(bit);
}

export function celebrate(list, cx, cy) {
  for (let i = 0; i < 24; i++) {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.5;
    const speed = 0.038 + Math.random() * 0.018;
    spawn(list, {
      x: cx + (Math.random() - 0.5) * 12,
      y: cy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      gravity: 0.00015,
      decay: 0.0005 + Math.random() * 0.00025,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      spin: 0.004 + Math.random() * 0.006,
    });
  }
}

/** One pixel near the pet while it is being dragged. Same bits celebrate uses. */
export function trail(list, vx, vy) {
  let trailCount = 0;
  for (const p of list) if (p.trail) trailCount += 1;
  if (trailCount >= TRAIL_CAP) return;
  const travel = Math.hypot(vx, vy);
  if (travel < 0.06) return;
  spawn(list, {
    x: GRID_W / 2 + (Math.random() - 0.5) * 14,
    y: GRID_H * 0.4 + (Math.random() - 0.5) * 10,
    vx: -vx * 0.02 + (Math.random() - 0.5) * 0.012,
    vy: -vy * 0.016 + 0.004 + (Math.random() - 0.5) * 0.008,
    gravity: 0.00004,
    life: 0.55 + Math.random() * 0.35,
    decay: 0.0018 + Math.random() * 0.0012,
    color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
    spin: 0.003 + Math.random() * 0.005,
    trail: true,
  });
}

export function stepConfetti(list, dt) {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.gravity * dt;
    p.phase += p.spin * dt;
    p.life -= p.decay * dt;
    if (p.life <= 0 || p.y > GRID_H + 2) list.splice(i, 1);
  }
}

export function drawConfetti(ctx, list) {
  for (const p of list) {
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
    const t = Math.abs(Math.sin(p.phase));
    ctx.fillStyle = p.color;
    if (t > 0.66) ctx.fillRect(x - 1, y, 3, 1);
    else if (t > 0.33) ctx.fillRect(x, y, 2, 2);
    else ctx.fillRect(x, y - 1, 1, 3);
    ctx.globalAlpha = 1;
  }
}
