/* Kirby Agents — Waddle Dee Town pixel furniture fallbacks, badges, typed work cues & held delivery parcels. */

import { LAYOUT, prefersReducedMotion } from "./sprites.js";

export const SPARKLE_COLORS = ["#FFD54F", "#FF8FC0", "#5CE0AE", "#80D8FF", "#FFF6B8"];

export function nearestCorridor(y) {
  let best = LAYOUT.corridors[0];
  let bestDist = Math.abs(y - best);
  for (const cy of LAYOUT.corridors) {
    const d = Math.abs(y - cy);
    if (d < bestDist) {
      bestDist = d;
      best = cy;
    }
  }
  return best;
}

export function drawFallbackStall(ctx, style, cx, yBottom) {
  const w = 138;
  const h = 90;
  const x = cx - w / 2;
  const y = yBottom - h;
  const isPink = style === "stall_pink";
  ctx.save();
  // Wooden support posts
  ctx.fillStyle = "#9C6640";
  ctx.strokeStyle = "#52321E";
  ctx.lineWidth = 2;
  ctx.fillRect(x + 10, y + 26, 8, h - 26);
  ctx.strokeRect(x + 10, y + 26, 8, h - 26);
  ctx.fillRect(x + w - 18, y + 26, 8, h - 26);
  ctx.strokeRect(x + w - 18, y + 26, 8, h - 26);

  // Wooden counter base
  ctx.fillStyle = "#F4DFC0";
  ctx.beginPath();
  ctx.roundRect(x + 6, y + h - 34, w - 12, 34, 6);
  ctx.fill();
  ctx.stroke();

  // Striped craft stall awning (berry-pink or mint-leaf)
  ctx.fillStyle = isPink ? "#F57CB1" : "#4BC290";
  ctx.strokeStyle = isPink ? "#9E2A5E" : "#1F704F";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, 30, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#FFFDF7";
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(x + 12 + i * 32, y + 2, 14, 26);
  }
  ctx.restore();
}

export function drawFallbackStumpStool(ctx, cx, yBottom) {
  ctx.save();
  ctx.fillStyle = "#9C653E";
  ctx.strokeStyle = "#4F2E1A";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(cx - 15, yBottom - 26, 30, 26, 5);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#E8C391";
  ctx.beginPath();
  ctx.ellipse(cx, yBottom - 25, 16, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawFallbackKirbyCushion(ctx, cx, yBottom) {
  ctx.save();
  ctx.fillStyle = "#FFAED3";
  ctx.strokeStyle = "#B83B78";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(cx, yBottom - 16, 26, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawFallbackKirbyPavilion(ctx, cx, yBottom) {
  const w = 240;
  const h = 124;
  const x = cx - w / 2;
  const y = yBottom - h;
  ctx.save();
  // Cottage arch roof
  ctx.fillStyle = "#FF86B8";
  ctx.strokeStyle = "#9C295B";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(x + 8, y, w - 16, 34, 14);
  ctx.fill();
  ctx.stroke();

  // Support pillars
  ctx.fillStyle = "#F5DFC2";
  ctx.strokeStyle = "#8A5A37";
  ctx.lineWidth = 2.5;
  ctx.fillRect(x + 18, y + 30, 14, h - 30);
  ctx.strokeRect(x + 18, y + 30, 14, h - 30);
  ctx.fillRect(x + w - 32, y + 30, 14, h - 30);
  ctx.strokeRect(x + w - 32, y + 30, 14, h - 30);

  // Warp Star delivery stand counter
  ctx.fillStyle = "#FFE6A8";
  ctx.strokeStyle = "#C47D22";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(x + 6, y + h - 46, w - 12, 46, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#FFD54F";
  ctx.font = "800 22px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("★", cx, y + 17);
  ctx.restore();
}

export function drawFallbackStarBarrel(ctx, cx, yBottom) {
  ctx.save();
  ctx.fillStyle = "#B97D4B";
  ctx.strokeStyle = "#543219";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(cx - 14, yBottom - 32, 28, 32, 6);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = "#6E4A2E";
  ctx.beginPath();
  ctx.moveTo(cx - 14, yBottom - 22); ctx.lineTo(cx + 14, yBottom - 22);
  ctx.moveTo(cx - 14, yBottom - 10); ctx.lineTo(cx + 14, yBottom - 10);
  ctx.stroke();

  ctx.fillStyle = "#FFD54F";
  ctx.font = "800 11px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("★", cx, yBottom - 16);
  ctx.restore();
}

export function drawStarShape(ctx, cx, cy, outerR, innerR, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = "#6E4A7E";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawStalledBadge(ctx, x, y, now) {
  const pulse = prefersReducedMotion() ? 1 : 0.88 + Math.sin(now / 260) * 0.14;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(pulse, pulse);

  ctx.fillStyle = "#FFF0C2";
  ctx.strokeStyle = "#C47510";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Clock hands
  ctx.strokeStyle = "#6E3B00";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -5.5);
  ctx.moveTo(0, 0);
  ctx.lineTo(4.2, 2);
  ctx.stroke();
  ctx.restore();
}

export function drawInputGateBadge(ctx, x, y, now) {
  const reduced = prefersReducedMotion();
  const bob = reduced ? 0 : Math.sin(now / 260) * 2.2;
  const pulse = reduced ? 1 : 0.94 + Math.sin(now / 220) * 0.08;
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y + bob));
  ctx.scale(pulse, pulse);

  // Small tail pointer
  ctx.fillStyle = "#3C244D";
  ctx.beginPath();
  ctx.moveTo(-5, 9);
  ctx.lineTo(0, 15);
  ctx.lineTo(5, 9);
  ctx.closePath();
  ctx.fill();

  // Golden-amber pixel pill with crisp dark plum outline
  ctx.fillStyle = "#FFD966";
  ctx.strokeStyle = "#3C244D";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(-15, -13, 30, 24, 6);
  ctx.fill();
  ctx.stroke();

  // Inner highlight bevel
  ctx.fillStyle = "#FFF5CC";
  ctx.fillRect(-12, -10, 24, 4);

  // Bold high-contrast "?" prompt mark
  ctx.fillStyle = "#3C244D";
  ctx.font = "900 15px ui-monospace, Menlo, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("?", 0, 0);
  ctx.restore();
}

export const APP_DISPLAY_NAMES = Object.freeze({
  docs: "Docs",
  sheets: "Sheets",
  slides: "Slides",
  gmail: "Mail",
  calendar: "Calendar",
  drive: "Drive",
  web: "Web",
  github: "GitHub",
  terminal: "Terminal",
});

export const PARCEL_DISPLAY_NAMES = Object.freeze({
  code: "Code",
  doc: "Doc",
  sheet: "Sheet",
  deck: "Slides",
  mail: "Email",
  research: "Research",
});

export function resolveEffectiveWorkMode(workerMode, displayMode) {
  if (displayMode === "knowledge") return "knowledge";
  if (displayMode === "swe") return "swe";
  return workerMode === "knowledge" ? "knowledge" : "swe";
}

export function drawWorkCue(ctx, activity, x, y, now, profile = {}) {
  const reduced = prefersReducedMotion();
  const cx = Math.round(x);
  const cy = Math.round(y);
  const workMode = profile.workMode === "knowledge" ? "knowledge" : "swe";
  const parcelKind = profile.parcelKind || "code";
  ctx.save();

  if (workMode === "knowledge") {
    const pulse = reduced ? 0.75 : 0.45 + 0.55 * Math.sin(now / 280);
    if (parcelKind === "doc") {
      // Crisp Google-Doc-style pixel sheet with blue header bar & pen spark
      ctx.fillStyle = "#3C244D";
      ctx.fillRect(cx - 8, cy - 7, 16, 14);
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(cx - 7, cy - 6, 14, 12);
      ctx.fillStyle = "#3B82D6";
      ctx.fillRect(cx - 7, cy - 6, 14, 3);
      ctx.fillStyle = "#B8C7DC";
      ctx.fillRect(cx - 5, cy - 1, 10, 1);
      ctx.fillRect(cx - 5, cy + 1, 8, 1);
      ctx.fillRect(cx - 5, cy + 3, 6, 1);
      ctx.fillStyle = `rgba(236, 92, 155, ${pulse.toFixed(2)})`;
      ctx.fillRect(cx + 4, cy + 2, 3, 3);
    } else if (parcelKind === "sheet") {
      // Emerald spreadsheet ledger grid with subtle active cell highlight
      ctx.fillStyle = "#3C244D";
      ctx.fillRect(cx - 9, cy - 6, 18, 13);
      ctx.fillStyle = "#F4FFF8";
      ctx.fillRect(cx - 8, cy - 5, 16, 11);
      ctx.fillStyle = "#249E6B";
      ctx.fillRect(cx - 8, cy - 5, 16, 3);
      ctx.fillStyle = "#B7E4CE";
      ctx.fillRect(cx - 2, cy - 2, 1, 8);
      ctx.fillRect(cx + 3, cy - 2, 1, 8);
      ctx.fillRect(cx - 8, cy + 1, 16, 1);
      ctx.fillStyle = `rgba(255, 206, 68, ${pulse.toFixed(2)})`;
      ctx.fillRect(cx - 7, cy - 1, 4, 2);
    } else if (parcelKind === "deck") {
      // Golden slide deck easel with tiny bar chart preview
      ctx.fillStyle = "#7D4C29";
      ctx.fillRect(cx - 6, cy + 5, 2, 3);
      ctx.fillRect(cx + 4, cy + 5, 2, 3);
      ctx.fillStyle = "#3C244D";
      ctx.fillRect(cx - 9, cy - 7, 18, 13);
      ctx.fillStyle = "#FFD94A";
      ctx.fillRect(cx - 8, cy - 6, 16, 11);
      ctx.fillStyle = "#FFFDF7";
      ctx.fillRect(cx - 6, cy - 4, 12, 7);
      ctx.fillStyle = "#EC5C9B";
      ctx.fillRect(cx - 4, cy, 2, 2);
      ctx.fillStyle = "#4A95DC";
      ctx.fillRect(cx - 1, cy - 2, 2, 4);
      ctx.fillStyle = "#2BA874";
      ctx.fillRect(cx + 2, cy - 3, 2, 5);
    } else if (parcelKind === "mail") {
      // Cream envelope with rose wax seal
      ctx.fillStyle = "#3C244D";
      ctx.fillRect(cx - 9, cy - 5, 18, 12);
      ctx.fillStyle = "#FFF8EB";
      ctx.fillRect(cx - 8, cy - 4, 16, 10);
      ctx.strokeStyle = "#C7A782";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx - 8, cy - 4);
      ctx.lineTo(cx, cy + 1);
      ctx.lineTo(cx + 8, cy - 4);
      ctx.stroke();
      ctx.fillStyle = "#EC5C9B";
      ctx.fillRect(cx - 2, cy - 1, 4, 4);
    } else if (parcelKind === "research") {
      // Sky-blue research magnifying lens / globe with sparkle glint
      ctx.fillStyle = "#8A542D";
      ctx.fillRect(cx + 3, cy + 2, 5, 3);
      ctx.fillStyle = "#3C244D";
      ctx.beginPath();
      ctx.arc(cx - 1, cy - 1, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#69C9FF";
      ctx.beginPath();
      ctx.arc(cx - 1, cy - 1, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#45B97C";
      ctx.fillRect(cx - 4, cy - 2, 3, 2);
      ctx.fillRect(cx, cy, 3, 2);
      ctx.fillStyle = `rgba(255, 255, 255, ${pulse.toFixed(2)})`;
      ctx.fillRect(cx - 4, cy - 4, 2, 2);
    } else {
      for (let i = 0; i < 3; i++) {
        const t = reduced ? 0.35 + i * 0.25 : ((now / 1500 + i * 0.33) % 1);
        const mx = cx - 4 + i * 5 + (reduced ? 0 : Math.sin(t * Math.PI * 2 + i) * 2);
        const my = cy - 2 - t * 14;
        const alpha = reduced ? 0.78 : Math.sin(t * Math.PI);
        ctx.fillStyle = i === 1
          ? `rgba(105, 201, 255, ${alpha.toFixed(2)})`
          : `rgba(255, 217, 74, ${alpha.toFixed(2)})`;
        ctx.fillRect(Math.round(mx), Math.round(my), 3, 3);
      }
    }
    ctx.restore();
    return;
  }

  if (activity === "reading") {
    // Open pixel book with subtle single-pixel page flip
    const flip = !reduced && Math.floor(now / 1100) % 2 === 1;
    ctx.fillStyle = "#3C244D";
    ctx.fillRect(cx - 9, cy - 6, 18, 12);
    ctx.fillStyle = "#5B8AD6";
    ctx.fillRect(cx - 8, cy - 5, 16, 10);
    ctx.fillStyle = "#FFFDF4";
    ctx.fillRect(cx - 7, cy - 4, 6, 8);
    ctx.fillRect(cx + 1, cy - 4, 6, 8);
    ctx.fillStyle = flip ? "#C8D6F0" : "#BFA282";
    ctx.fillRect(flip ? cx - 4 : cx + 3, cy - 2, 3, 1);
    ctx.fillRect(cx - 6, cy, 4, 1);
    ctx.fillRect(cx + 2, cy, 4, 1);
    if (!reduced) {
      ctx.fillStyle = flip ? "#FFFFFF" : "#FFF3B0";
      ctx.fillRect(flip ? cx - 2 : cx + 1, cy - 5, 2, 2);
    }
  } else if (activity === "editing") {
    // Tiny pixel parchment + pulsing quill glint spark
    const glint = reduced ? 0.8 : 0.45 + 0.55 * Math.sin(now / 240);
    ctx.fillStyle = "#3C244D";
    ctx.fillRect(cx - 7, cy - 6, 14, 12);
    ctx.fillStyle = "#FFF9E4";
    ctx.fillRect(cx - 6, cy - 5, 12, 10);
    ctx.fillStyle = "#BFA282";
    ctx.fillRect(cx - 4, cy - 3, 8, 1);
    ctx.fillRect(cx - 4, cy, 6, 1);
    ctx.fillRect(cx - 4, cy + 2, 5, 1);
    // Tiny stylus + sparkle
    ctx.fillStyle = "#EC5C9B";
    ctx.fillRect(cx + 3, cy - 8, 3, 7);
    ctx.fillStyle = `rgba(255, 217, 74, ${glint.toFixed(2)})`;
    ctx.fillRect(cx + 6, cy - 10, 3, 3);
    ctx.fillRect(cx + 1, cy - 11, 2, 2);
  } else if (activity === "running") {
    // Tiny pixel terminal box with blinking emerald/gold LED
    const phase = reduced ? 0 : Math.floor(now / 360) % 2;
    ctx.fillStyle = "#3C244D";
    ctx.fillRect(cx - 8, cy - 6, 16, 12);
    ctx.fillStyle = "#2E2142";
    ctx.fillRect(cx - 6, cy - 4, 12, 8);
    ctx.fillStyle = phase === 0 ? "#4CE39C" : "#FFD94A";
    ctx.fillRect(cx - 4, cy - 2, 3, 3);
    ctx.fillStyle = phase === 1 ? "#4CE39C" : "#80D8FF";
    ctx.fillRect(cx + 1, cy, 4, 2);
    // Tiny cursor blip
    if (reduced || phase === 0) {
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(cx + 2, cy - 3, 2, 1);
    }
  } else {
    // Generic active / thinking: 2-3 gentle floating golden pixel craft motes
    for (let i = 0; i < 3; i++) {
      const t = reduced ? 0.35 + i * 0.25 : ((now / 1500 + i * 0.33) % 1);
      const mx = cx - 4 + i * 5 + (reduced ? 0 : Math.sin(t * Math.PI * 2 + i) * 2);
      const my = cy - 2 - t * 14;
      const alpha = reduced ? 0.78 : Math.sin(t * Math.PI);
      ctx.fillStyle = i === 1
        ? `rgba(255, 143, 192, ${alpha.toFixed(2)})`
        : `rgba(255, 217, 74, ${alpha.toFixed(2)})`;
      ctx.fillRect(Math.round(mx), Math.round(my), 3, 3);
    }
  }

  ctx.restore();
}

export function drawHeldParcel(ctx, parcelKind, x, y, now) {
  const reduced = prefersReducedMotion();
  const bob = reduced ? 0 : Math.sin(now / 210) * 1.4;
  const cx = Math.round(x);
  const cy = Math.round(y + bob);
  ctx.save();
  ctx.fillStyle = "#3C244D";
  ctx.fillRect(cx - 8, cy - 7, 16, 14);

  if (parcelKind === "deck") {
    ctx.fillStyle = "#FFD94A";
    ctx.fillRect(cx - 7, cy - 6, 14, 12);
    ctx.fillStyle = "#FFFDF7";
    ctx.fillRect(cx - 5, cy - 4, 10, 8);
    ctx.fillStyle = "#EC5C9B";
    ctx.fillRect(cx - 3, cy, 2, 3);
    ctx.fillStyle = "#3B82D6";
    ctx.fillRect(cx, cy - 2, 2, 5);
    ctx.fillStyle = "#249E6B";
    ctx.fillRect(cx + 3, cy - 1, 2, 4);
  } else if (parcelKind === "doc") {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(cx - 7, cy - 6, 14, 12);
    ctx.fillStyle = "#3B82D6";
    ctx.fillRect(cx - 7, cy - 6, 14, 3);
    ctx.fillStyle = "#A9BEDB";
    ctx.fillRect(cx - 5, cy - 1, 9, 1);
    ctx.fillRect(cx - 5, cy + 2, 7, 1);
  } else if (parcelKind === "sheet") {
    ctx.fillStyle = "#F4FFF8";
    ctx.fillRect(cx - 7, cy - 6, 14, 12);
    ctx.fillStyle = "#249E6B";
    ctx.fillRect(cx - 7, cy - 6, 14, 3);
    ctx.fillStyle = "#A9DFC3";
    ctx.fillRect(cx - 1, cy - 3, 1, 9);
    ctx.fillRect(cx - 7, cy + 1, 14, 1);
  } else if (parcelKind === "mail") {
    ctx.fillStyle = "#FFF8EB";
    ctx.fillRect(cx - 7, cy - 6, 14, 12);
    ctx.fillStyle = "#EC5C9B";
    ctx.fillRect(cx - 2, cy - 1, 4, 4);
  } else if (parcelKind === "research") {
    ctx.fillStyle = "#7AD6FF";
    ctx.fillRect(cx - 7, cy - 6, 14, 12);
    ctx.fillStyle = "#FFFDF7";
    ctx.fillRect(cx - 4, cy - 3, 8, 6);
    ctx.fillStyle = "#FFD54F";
    ctx.fillRect(cx - 1, cy - 1, 2, 2);
  } else {
    // Code star-scroll parcel
    ctx.fillStyle = "#FFF3C2";
    ctx.fillRect(cx - 7, cy - 6, 14, 12);
    ctx.fillStyle = "#EC5C9B";
    ctx.fillRect(cx - 7, cy - 1, 14, 3);
    ctx.fillStyle = "#FFD54F";
    ctx.fillRect(cx - 2, cy - 2, 4, 5);
  }

  ctx.restore();
}
