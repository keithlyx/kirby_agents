/* Kirby Agents — Kirby Coordinator at the Warp Star Delivery Pavilion. */

import {
  FRAMES,
  LAYOUT,
  DEFAULT_COORDINATOR,
  drawTownSprite,
  drawCharacterFrame,
  loadCharacterSheet,
  prefersReducedMotion,
} from "./sprites.js";
import { CoordinatorBubble } from "./bubbles.js";
import {
  SPARKLE_COLORS,
  drawFallbackKirbyCushion,
  drawFallbackKirbyPavilion,
  drawStarShape,
} from "./town-props.js";
import { createTreatReaction, drawActorTreatFx, getTreatHopOffset } from "./treats.js";

/* ====================================== Kirby — Warp Star Pavilion Leader */
export class Coordinator {
  constructor() {
    this.meta = { ...DEFAULT_COORDINATOR };
    this.nodUntil = 0;
    this.bubble = new CoordinatorBubble();
    this.sparkles = [];
    this.treatFx = null;
    loadCharacterSheet(this.meta.sheetUrl);
  }

  setMeta(meta) {
    if (!meta || typeof meta !== "object") return;
    this.meta = {
      id: meta.id || DEFAULT_COORDINATOR.id,
      displayName: meta.displayName || DEFAULT_COORDINATOR.displayName,
      portraitUrl: meta.portraitUrl || DEFAULT_COORDINATOR.portraitUrl,
      sheetUrl: meta.sheetUrl || DEFAULT_COORDINATOR.sheetUrl,
    };
    loadCharacterSheet(this.meta.sheetUrl);
  }

  nod(now) {
    this.nodUntil = now + 780;
    this.bubble.cheer(now, 2400);
    this.sparkles = [];
    const count = prefersReducedMotion() ? 2 : 6;
    for (let i = 0; i < count; i++) {
      this.sparkles.push({
        x: LAYOUT.boss.x + (Math.random() - 0.5) * 54,
        y: LAYOUT.boss.bossBottom - 54,
        vy: -24 - Math.random() * 20,
        size: 4 + Math.random() * 2.5,
        color: SPARKLE_COLORS[i % SPARKLE_COLORS.length],
        born: now,
        life: 650,
      });
    }
  }

  giveTreat(kind = "tomato", now = performance.now()) {
    this.treatFx = createTreatReaction(kind, now);
    this.nodUntil = Math.max(this.nodUntil, now + 780);
    const count = prefersReducedMotion() ? 2 : 6;
    for (let i = 0; i < count; i++) {
      this.sparkles.push({
        x: LAYOUT.boss.x + (Math.random() - 0.5) * 54,
        y: LAYOUT.boss.bossBottom - 54,
        vy: -24 - Math.random() * 20,
        size: 4 + Math.random() * 2.5,
        color: SPARKLE_COLORS[i % SPARKLE_COLORS.length],
        born: now,
        life: 650,
      });
    }
  }

  update(now, dt) {
    if (this.treatFx && now - this.treatFx.startMs >= this.treatFx.durationMs) {
      this.treatFx = null;
    }
    if (this.sparkles.length) {
      for (const sp of this.sparkles) {
        sp.y += (sp.vy * dt) / 1000;
      }
      this.sparkles = this.sparkles.filter((sp) => now - sp.born < sp.life);
    }
  }

  draw(ctx, now, deliveredPile) {
    const nodding = now < this.nodUntil;
    const reduced = prefersReducedMotion();
    const idleBob = reduced ? 0 : Math.sin(now / 580) * 1.6;
    const nodDy = (nodding && !reduced ? -Math.abs(Math.sin((this.nodUntil - now) / 120)) * 6 : idleBob)
      + getTreatHopOffset(this.treatFx, now, reduced);
    const frame = nodding ? FRAMES.CELEBRATE_HOP : FRAMES.IDLE_FRONT;

    // 1. Kirby's Warp Star Delivery Stand & Cottage Arch
    if (!drawTownSprite(ctx, "kirby_pavilion", LAYOUT.boss.x, LAYOUT.boss.pavilionBottom)) {
      drawFallbackKirbyPavilion(ctx, LAYOUT.boss.x, LAYOUT.boss.pavilionBottom);
    }

    // 2. Star-trimmed plush cushion cleanly seated inside the pavilion
    if (!drawTownSprite(ctx, "kirby_cushion", LAYOUT.boss.x, LAYOUT.boss.cushionBottom, { dy: nodDy * 0.25 })) {
      drawFallbackKirbyCushion(ctx, LAYOUT.boss.x, LAYOUT.boss.cushionBottom);
    }

    // 3. Kirby sitting cleanly & visibly at the Warp Star Delivery Stand
    drawCharacterFrame(ctx, this.meta.sheetUrl, frame, LAYOUT.boss.x, LAYOUT.boss.bossBottom, {
      width: 72,
      dy: nodDy,
      fallbackKey: this.meta.id,
    });

    // 4. Star-stamped delivered scroll inbox stack on Kirby's stand counter
    if (deliveredPile > 0) {
      ctx.save();
      for (let i = 0; i < deliveredPile; i++) {
        const px = LAYOUT.boss.inboxX + (i % 2) * 5;
        const py = LAYOUT.boss.inboxY - i * 4.5;
        ctx.fillStyle = "#FFF9E6";
        ctx.strokeStyle = "#C48A2A";
        ctx.lineWidth = 1.2;
        ctx.fillRect(px, py, 28, 5);
        ctx.strokeRect(px, py, 28, 5);
        if (i === deliveredPile - 1) {
          ctx.fillStyle = "#EC5C9B";
          ctx.beginPath();
          ctx.arc(px + 14, py + 2.5, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 5. ★ Kirby nameplate at base of Warp Star Pavilion
    ctx.save();
    const label = "★ " + this.meta.displayName;
    ctx.font = "800 11px 'Inter', sans-serif";
    const tw = Math.max(82, ctx.measureText(label).width + 20);
    const nx = Math.round(LAYOUT.boss.x - tw / 2);
    const ny = LAYOUT.boss.pavilionBottom - 16;
    ctx.fillStyle = "#FFF4D9";
    ctx.strokeStyle = "#C84B84";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(nx, ny, tw, 18, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#291D38";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, LAYOUT.boss.x, ny + 9.5);
    ctx.restore();

    // 6. Delivery celebration sparkles
    for (const sp of this.sparkles) {
      const t = (now - sp.born) / sp.life;
      if (t >= 1) continue;
      ctx.save();
      ctx.globalAlpha = 1 - t;
      drawStarShape(ctx, sp.x, sp.y, sp.size, sp.size * 0.45, sp.color);
      ctx.restore();
    }

    if (this.treatFx) {
      drawActorTreatFx(ctx, this.treatFx, LAYOUT.boss.x, LAYOUT.boss.bossBottom - 44, now);
    }
  }

  drawBubble(ctx, now) {
    this.bubble.draw(ctx, LAYOUT.boss.headX, LAYOUT.boss.headY, now);
  }
}
