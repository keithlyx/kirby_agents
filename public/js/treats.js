/* Kirby Agents — client-side Kirby treat toss & hop reactions (zero state mutation). */

import { prefersReducedMotion } from "./sprites.js";
import { drawStarShape } from "./town-props.js";

/** @type {readonly ("coffee" | "tomato" | "star")[]} */
export const TREAT_KINDS = Object.freeze(["coffee", "tomato", "star"]);
export const TREAT_DURATION_MS = 1800;
export const TREAT_POP_MS = 420;
const TREAT_HOP_WINDOW_MS = 380;

/**
 * Pick one random treat kind for canvas click/right-click reactions.
 * @param {() => number} [rng]
 * @returns {"coffee" | "tomato" | "star"}
 */
export function pickRandomTreat(rng = Math.random) {
  const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * TREAT_KINDS.length);
  return TREAT_KINDS[idx];
}

/**
 * Build a temporary client-side treat reaction descriptor.
 * @param {string} [kind]
 * @param {number} [now]
 * @returns {{ kind: "coffee" | "tomato" | "star", startMs: number, durationMs: number, popMs: number }}
 */
export function createTreatReaction(kind = "coffee", now = performance.now()) {
  const normalized = kind === "tomato" || kind === "star" ? kind : "coffee";
  return {
    kind: normalized,
    startMs: now,
    durationMs: TREAT_DURATION_MS,
    popMs: TREAT_POP_MS,
  };
}

/**
 * Compute the vertical hop offset (<= 0) during the post-catch phase.
 * @param {{ kind: string, startMs: number, durationMs: number, popMs: number } | null | undefined} treat
 * @param {number} now
 * @param {boolean} [reduced]
 * @returns {number}
 */
export function getTreatHopOffset(treat, now, reduced = false) {
  if (!treat || reduced) return 0;
  const elapsed = now - treat.startMs;
  if (elapsed < treat.popMs || elapsed >= treat.durationMs) return 0;
  const span = Math.max(1, treat.durationMs - treat.popMs);
  const t = Math.min(1, Math.max(0, (elapsed - treat.popMs) / span));
  return -Math.abs(Math.sin(t * Math.PI * 2)) * 10 * (1 - t * 0.45);
}

/**
 * Whether the character should briefly show the happy hop frame after catching a treat.
 * @param {{ kind: string, startMs: number, durationMs: number, popMs: number } | null | undefined} treat
 * @param {number} now
 * @returns {boolean}
 */
export function isTreatHopping(treat, now) {
  if (!treat) return false;
  const elapsed = now - treat.startMs;
  return elapsed >= treat.popMs && elapsed <= treat.popMs + TREAT_HOP_WINDOW_MS;
}

/**
 * Draw a tiny pixel-clean Kirby treat icon centered at (x, y).
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} kind
 * @param {number} x
 * @param {number} y
 * @param {number} now
 * @param {number} [scale]
 */
export function drawTreatProp(ctx, kind, x, y, now, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  if (scale !== 1) ctx.scale(scale, scale);

  if (kind === "tomato") {
    // Maxim Tomato: green leaf crown + crimson body + white "M"
    ctx.fillStyle = "#3FA64C";
    ctx.strokeStyle = "#1E5B2A";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-4, -5);
    ctx.lineTo(0, -10);
    ctx.lineTo(4, -5);
    ctx.lineTo(0, -6.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#E63946";
    ctx.strokeStyle = "#7D1622";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 1, 7.5, 6.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#FFFDF6";
    ctx.font = "900 8px 'Inter', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("M", 0, 1.5);
  } else if (kind === "star") {
    // Star Candy: glowing golden star with white specular glint
    drawStarShape(ctx, 0, 0, 9, 4.4, "#FFD54F");
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(-2, -2, 1.8, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Waddle Dee Café Coffee: cream ceramic mug + handle + dark roast + steam curls
    ctx.strokeStyle = "#6B4F3B";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(5.5, 1, 3.2, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();

    ctx.fillStyle = "#FFF8EC";
    ctx.strokeStyle = "#6B4F3B";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-6, -4.5, 12, 11, [1.5, 1.5, 3, 3]);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#5A3821";
    ctx.beginPath();
    ctx.ellipse(0, -3.5, 5, 1.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Accent stripe
    ctx.fillStyle = "#EC5C9B";
    ctx.fillRect(-5, 0.5, 10, 2);

    // Subtle rising steam curls
    const wave = Math.sin(now / 140) * 1.4;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-2.5, -7);
    ctx.quadraticCurveTo(-2.5 + wave, -10.5, -1, -13.5);
    ctx.moveTo(2, -7);
    ctx.quadraticCurveTo(2 - wave, -10.5, 3.2, -13.5);
    ctx.stroke();
  }

  ctx.restore();
}

function drawTinyHeart(ctx, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "#FF6BA6";
  ctx.strokeStyle = "#A32D5E";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.55);
  ctx.bezierCurveTo(-size, 0, -size, -size * 0.8, 0, -size * 0.2);
  ctx.bezierCurveTo(size, -size * 0.8, size, 0, 0, size * 0.55);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/**
 * Render an active treat toss arc and post-catch celebration above an actor.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ kind: string, startMs: number, durationMs: number, popMs: number } | null | undefined} treat
 * @param {number} targetX
 * @param {number} targetY
 * @param {number} now
 */
export function drawActorTreatFx(ctx, treat, targetX, targetY, now) {
  if (!treat) return;
  const elapsed = now - treat.startMs;
  if (elapsed < 0 || elapsed >= treat.durationMs) return;

  const reduced = prefersReducedMotion();
  ctx.save();

  if (elapsed < treat.popMs) {
    const t = Math.min(1, elapsed / treat.popMs);
    if (reduced) {
      ctx.globalAlpha = Math.min(1, t * 2);
      drawTreatProp(ctx, treat.kind, targetX, targetY - 12, now, 1);
    } else {
      const x = (targetX - 30) + 30 * t;
      const y = (targetY - 26) + 26 * t - Math.sin(Math.PI * t) * 26;
      drawTreatProp(ctx, treat.kind, x, y, now, 0.92 + 0.16 * Math.sin(Math.PI * t));
    }
  } else {
    const postSpan = Math.max(1, treat.durationMs - treat.popMs);
    const t = Math.min(1, (elapsed - treat.popMs) / postSpan);
    const alpha = Math.max(0, 1 - Math.max(0, (t - 0.35) / 0.65));
    const rise = reduced ? 12 : 10 + t * 24;
    ctx.globalAlpha = alpha;
    drawTreatProp(ctx, treat.kind, targetX, targetY - rise, now, 1.05 - t * 0.15);

    if (treat.kind === "tomato" || treat.kind === "coffee") {
      drawTinyHeart(ctx, targetX + 13, targetY - rise - 8 - (reduced ? 0 : t * 8), 4.5);
    } else {
      drawStarShape(ctx, targetX + 13, targetY - rise - 8 - (reduced ? 0 : t * 8), 4.8, 2.2, "#FFF59D");
    }
  }

  ctx.restore();
}
