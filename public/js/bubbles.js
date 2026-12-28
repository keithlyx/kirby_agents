/* Dreamland Office — two-pass cloud speech bubbles (strict clipping, CJK + Latin
   wrapping, 3-line scroll, error & stalled moods) and cheerful Coordinator bubbles */

import { LAYOUT, prefersReducedMotion } from "./sprites.js";

const BUBBLE_FONT = "600 12.5px 'Inter','PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif";
const COORD_FONT = "700 14px 'Inter','PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif";

export const BUBBLE = {
  width: 212,
  padX: 15,
  padY: 11,
  lineH: 16.5,
  maxLines: 3,
  scrollMs: 1600,
  scrollAnimMs: 320,
};

/** Wrap text into lines fitting maxW; handles both Latin words and CJK characters */
export function wrapText(ctx, text, maxW) {
  const lines = [];
  for (const para of String(text).split("\n")) {
    if (!para) {
      lines.push("");
      continue;
    }
    let cur = "";
    const tokens = para.match(/[A-Za-z0-9_'./:#-]+\s*|\s+|./gu) || [];
    for (const tk of tokens) {
      const probe = cur + tk;
      if (cur && ctx.measureText(probe).width > maxW) {
        lines.push(cur.replace(/\s+$/, ""));
        cur = tk.replace(/^\s+/, "");
        while (ctx.measureText(cur).width > maxW && cur.length > 1) {
          let n = cur.length - 1;
          while (n > 1 && ctx.measureText(cur.slice(0, n)).width > maxW) n--;
          lines.push(cur.slice(0, n));
          cur = cur.slice(n);
        }
      } else {
        cur = probe;
      }
    }
    if (cur) lines.push(cur.replace(/\s+$/, ""));
  }
  return lines;
}

/** Build two-pass cloud path: rounded body + 3 top bumps + tail circles toward (tx, ty) */
function cloudPath(cx, top, w, h, tx, ty, inflate = 0) {
  const p = new Path2D();
  const r = 16 + inflate;
  const x = cx - w / 2 - inflate;
  const y = top - inflate;
  const bw = w + inflate * 2;
  const bh = h + inflate * 2;

  p.moveTo(x + r, y);
  p.lineTo(x + bw - r, y);
  p.arcTo(x + bw, y, x + bw, y + r, r);
  p.lineTo(x + bw, y + bh - r);
  p.arcTo(x + bw, y + bh, x + bw - r, y + bh, r);
  p.lineTo(x + r, y + bh);
  p.arcTo(x, y + bh, x, y + bh - r, r);
  p.lineTo(x, y + r);
  p.arcTo(x, y, x + r, y, r);
  p.closePath();

  const bumps = [[0.26, 12], [0.5, 16], [0.74, 11]];
  for (const [fx, br] of bumps) {
    const bx = cx - w / 2 + w * fx;
    const by = top + 2;
    const R = br + inflate;
    p.moveTo(bx + R, by);
    p.arc(bx, by, R, 0, Math.PI * 2);
  }

  const dx = tx - cx;
  const dy = ty - (top + h);
  if (dy > 4) {
    const steps = Math.max(2, Math.min(4, Math.round(dy / 12)));
    for (let i = 1; i <= steps; i++) {
      const t = i / (steps + 1);
      const bx = cx + dx * t;
      const by = top + h + dy * t;
      const br = 5.6 - i * 1.15 + (i === 1 ? inflate : 0);
      if (br <= 1.5) break;
      p.moveTo(bx + br, by);
      p.arc(bx, by, br, 0, Math.PI * 2);
    }
  }
  return p;
}

const MOOD_PALETTES = {
  normal: {
    outline: "#6E4A7E",
    fill: "#FFFDF9",
    text: "#2B1F3A",
  },
  error: {
    outline: "#B42B37",
    fill: "#FFE4E6",
    text: "#7D1620",
  },
  stalled: {
    outline: "#C27512",
    fill: "#FFF4D4",
    text: "#6E3B00",
  },
  dim: {
    outline: "#8C78A6",
    fill: "rgba(250, 246, 255, 0.90)",
    text: "#4B3B5E",
  },
};

export class CloudBubble {
  constructor() {
    this.text = "";
    this.lines = [];
    this.scrollIdx = 0;
    this.scrollAnim = 0;
    this.lastScroll = 0;
    this.visible = true;
    this.mood = "normal"; // normal | error | stalled | dim
    this.bounds = null;
    this.dirty = true;
    this._needsSnap = false;
  }

  setText(text) {
    const clean = String(text || "").trim();
    if (clean === this.text) return;
    this.text = clean;
    this.dirty = true;
    this._needsSnap = true;
  }

  rewrap(ctx) {
    ctx.save();
    ctx.font = BUBBLE_FONT;
    this.lines = wrapText(ctx, this.text, BUBBLE.width - BUBBLE.padX * 2);
    ctx.restore();
    if (this._needsSnap) {
      this.scrollIdx = Math.max(0, this.lines.length - BUBBLE.maxLines);
      this._needsSnap = false;
    }
    this.dirty = false;
  }

  update(now) {
    const extra = this.lines.length - BUBBLE.maxLines;
    if (extra <= 0) return;
    if (prefersReducedMotion()) {
      this.scrollIdx = extra;
      this.scrollAnim = 0;
      return;
    }
    if (this.scrollAnim > 0) {
      this.scrollAnim = Math.min(1, this.scrollAnim + 16 / BUBBLE.scrollAnimMs);
      return;
    }
    if (now - this.lastScroll > BUBBLE.scrollMs) {
      this.lastScroll = now;
      this.scrollAnim = 0.0001;
      this.scrollIdx = (this.scrollIdx + 1) % (extra + 1);
    }
  }

  draw(ctx, cx, headX, headY, now) {
    const displayText = this.text || (this.mood === "stalled" ? "Stalled — waiting for output…" : "");
    if (!this.visible || !displayText) {
      this.bounds = null;
      return;
    }
    if (displayText !== this.text) {
      this.text = displayText;
      this.dirty = true;
    }
    if (this.dirty) this.rewrap(ctx);

    const maxTextW = BUBBLE.width - BUBBLE.padX * 2;
    const innerH = BUBBLE.maxLines * BUBBLE.lineH + BUBBLE.padY * 2;
    const bodyW = BUBBLE.width;
    const bodyH = innerH + 4;
    const top = Math.max(20, headY - 26 - bodyH);
    const palette = MOOD_PALETTES[this.mood] || MOOD_PALETTES.normal;

    ctx.save();
    // Pass 1: inflated silhouette in outline color
    ctx.fillStyle = palette.outline;
    ctx.fill(cloudPath(cx, top, bodyW, bodyH, headX, headY - 4, 3));
    // Pass 2: normal fill (merges cleanly without interior seam lines)
    const path = cloudPath(cx, top, bodyW, bodyH, headX, headY - 4, 0);
    ctx.fillStyle = palette.fill;
    ctx.fill(path);

    // Clip strictly inside the cloud body
    ctx.clip(path);
    ctx.font = BUBBLE_FONT;
    ctx.fillStyle = palette.text;
    ctx.textBaseline = "top";

    const n = BUBBLE.maxLines;
    const total = this.lines.length;
    const extra = total - n;
    let firstLine = Math.min(this.scrollIdx, Math.max(0, extra));
    let yOff = 0;
    if (this.scrollAnim > 0) {
      const t = 1 - Math.pow(1 - this.scrollAnim, 3);
      yOff = -BUBBLE.lineH * t;
      if (this.scrollAnim >= 1) this.scrollAnim = 0;
      firstLine = Math.max(0, firstLine - 1);
    }

    const textX = cx - maxTextW / 2;
    for (let i = 0; i < n + 1; i++) {
      const li = firstLine + i;
      if (li >= total) break;
      let s = this.lines[li];
      const y = top + BUBBLE.padY + 2 + i * BUBBLE.lineH + yOff;
      if (y > top + bodyH - BUBBLE.padY) break;
      if (i === n - 1 && li < total - 1 && this.scrollAnim === 0) {
        while (s && ctx.measureText(s + "…").width > maxTextW) s = s.slice(0, -1);
        s += "…";
      }
      ctx.fillText(s, textX, y);
    }
    ctx.restore();

    // Optional compact "Stalled" tag pill at top-right corner of stalled bubble
    if (this.mood === "stalled") {
      ctx.save();
      const bx = cx + bodyW / 2 - 62;
      const by = top - 11;
      ctx.fillStyle = "#D98218";
      ctx.strokeStyle = "#6E3B00";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(bx, by, 58, 17, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "800 10px 'Inter', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("STALLED", bx + 29, by + 9);
      ctx.restore();
    }

    this.bounds = { x: cx - bodyW / 2, y: top - 16, w: bodyW, h: bodyH + 34 };
  }

  hitTest(px, py) {
    const b = this.bounds;
    return !!b && px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h;
  }
}

/* ====================================== Star Coordinator Cheerful Bubbles */
const COORDINATOR_PHRASES = [
  "Poyo! Great teamwork!",
  "Star deliverables incoming!",
  "Dream Land runs on parallel power!",
  "Take a meadow break when done!",
  "Every subagent shines bright!",
  "Warp-speed progress today!",
];

export class CoordinatorBubble {
  constructor() {
    this.text = null;
    this.until = 0;
    this.since = 0;
    this.pool = [];
  }

  cheer(now, ms = 3800, customText = null) {
    if (customText) {
      this.text = customText;
    } else {
      if (!this.pool.length) this.pool = [...COORDINATOR_PHRASES];
      const idx = Math.floor(Math.random() * this.pool.length);
      this.text = this.pool.splice(idx, 1)[0];
    }
    this.since = now;
    this.until = now + ms;
  }

  draw(ctx, headX, headY, now) {
    if (!this.text || now > this.until) return;
    const age = now - this.since;
    const pop = prefersReducedMotion()
      ? 1
      : age < 180 ? 0.72 + 0.28 * (age / 180) : 1;

    ctx.save();
    ctx.font = COORD_FONT;
    const label = "★ " + this.text;
    const tw = ctx.measureText(label).width;
    const w = Math.min(Math.max(tw + 32, 160), 320);
    const h = 38;
    const bx = Math.max(10, Math.min(LAYOUT.W - w - 10, headX - w * 0.55));
    const by = Math.max(10, headY - h - 22);

    ctx.translate(bx + w / 2, by + h / 2);
    ctx.scale(pop, pop);
    ctx.translate(-(bx + w / 2), -(by + h / 2));

    const rrect = (inset) => {
      const p = new Path2D();
      const r = 12 - inset * 0.5;
      const x0 = bx + inset;
      const y0 = by + inset;
      const x1 = bx + w - inset;
      const y1 = by + h - inset;
      p.moveTo(x0 + r, y0);
      p.lineTo(x1 - r, y0);
      p.arcTo(x1, y0, x1, y0 + r, r);
      p.lineTo(x1, y1 - r);
      p.arcTo(x1, y1, x1 - r, y1, r);
      p.lineTo(x0 + r, y1);
      p.arcTo(x0, y1, x0, y1 - r, r);
      p.lineTo(x0, y0 + r);
      p.arcTo(x0, y0, x0 + r, y0, r);
      p.closePath();
      return p;
    };

    const tailX = Math.max(bx + 24, Math.min(bx + w - 24, headX));
    const spike = (grow) => {
      const p = new Path2D();
      p.moveTo(tailX - 9 - grow, by + h - 2);
      p.lineTo(tailX, by + h + 15 + grow);
      p.lineTo(tailX + 9 + grow, by + h - 2);
      p.closePath();
      return p;
    };

    // Two-pass merged silhouette
    ctx.fillStyle = "#C84B84";
    ctx.fill(rrect(-3));
    ctx.fill(spike(3));

    ctx.fillStyle = "#FFF4D9";
    const body = rrect(0);
    ctx.fill(body);
    ctx.fill(spike(0));

    ctx.save();
    ctx.clip(body);
    ctx.fillStyle = "#2B1F3A";
    ctx.textBaseline = "middle";
    let text = label;
    const maxW = w - 24;
    while (text.length > 3 && ctx.measureText(text).width > maxW) text = text.slice(0, -1);
    if (text !== label) text = text.slice(0, -1) + "…";
    ctx.fillText(text, bx + w / 2 - ctx.measureText(text).width / 2, by + h / 2 + 1);
    ctx.restore();
    ctx.restore();
  }
}
