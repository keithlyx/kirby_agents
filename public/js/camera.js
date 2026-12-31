/* Kirby Agents — steady same-scale 2D camera for Waddle Dee Town.
   Frames a cozy close-up of Town Square in narrow sidebars at the exact same
   character scale whether 2, 6, 16, or 30 agents are active. */

import { LAYOUT, prefersReducedMotion } from "./sprites.js";

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export class TownCamera {
  constructor() {
    const square = LAYOUT.districts[1] || { centerX: LAYOUT.W / 2, centerY: 410 };
    this.x = square.centerX;
    this.y = 398;
    this.scale = 1;
    this.viewW = 1280;
    this.viewH = 720;
    this.anim = null;
  }

  /**
   * Scale depends strictly on viewport dimensions — never on agent count.
   * In a 380–460px narrow Codex sidebar this frames Town Square (~446 world
   * units wide) so Star Allies render chunky and readable (~53–64px wide).
   */
  computeScale(viewW, viewH) {
    if (viewW <= 560) {
      return clamp(viewW / 446, 0.72, 1.42);
    }
    if (viewW <= 920) {
      return clamp(viewW / 690, 0.72, 1.42);
    }
    return clamp(Math.min(viewW / 1140, viewH / 630), 0.72, 1.42);
  }

  setViewport(viewW, viewH) {
    const w = Math.max(120, Number(viewW) || 1280);
    const h = Math.max(120, Number(viewH) || 720);
    this.viewW = w;
    this.viewH = h;
    this.scale = this.computeScale(w, h);
    this.clampPosition();
  }

  getVisibleWorldSize() {
    return {
      w: this.viewW / this.scale,
      h: this.viewH / this.scale,
    };
  }

  clampPosition() {
    const { w: visW, h: visH } = this.getVisibleWorldSize();
    if (visW >= LAYOUT.W) {
      this.x = LAYOUT.W / 2;
    } else {
      this.x = clamp(this.x, visW / 2, LAYOUT.W - visW / 2);
    }
    if (visH >= LAYOUT.H) {
      this.y = 390;
    } else {
      this.y = clamp(this.y, visH / 2, LAYOUT.H - visH / 2);
    }
  }

  canPanX() {
    return this.getVisibleWorldSize().w < LAYOUT.W - 2;
  }

  panBy(worldDx, worldDy) {
    this.anim = null;
    this.x += worldDx;
    this.y += worldDy;
    this.clampPosition();
  }

  jumpTo(worldX, worldY, now = performance.now(), durationMs = 320) {
    const { w: visW, h: visH } = this.getVisibleWorldSize();
    const targetX = visW >= LAYOUT.W ? LAYOUT.W / 2 : clamp(worldX, visW / 2, LAYOUT.W - visW / 2);
    const targetY = visH >= LAYOUT.H ? 390 : clamp(worldY, visH / 2, LAYOUT.H - visH / 2);

    if (prefersReducedMotion() || durationMs <= 0 || Math.hypot(targetX - this.x, targetY - this.y) < 2) {
      this.anim = null;
      this.x = targetX;
      this.y = targetY;
      this.clampPosition();
      return;
    }

    this.anim = {
      fromX: this.x,
      fromY: this.y,
      toX: targetX,
      toY: targetY,
      start: now,
      duration: durationMs,
    };
  }

  jumpToDistrict(districtId, now = performance.now()) {
    const found = (LAYOUT.districts || []).find((d) => d.id === districtId);
    if (!found) return false;
    this.jumpTo(found.centerX, found.centerY, now, 320);
    return true;
  }

  currentDistrict() {
    const districts = LAYOUT.districts || [];
    for (const d of districts) {
      if (this.x >= d.minX && this.x < d.maxX) return d.id;
    }
    return districts[1]?.id || "square";
  }

  update(now) {
    if (!this.anim) return;
    const t = Math.min(1, Math.max(0, (now - this.anim.start) / this.anim.duration));
    const ease = 1 - Math.pow(1 - t, 3);
    this.x = this.anim.fromX + (this.anim.toX - this.anim.fromX) * ease;
    this.y = this.anim.fromY + (this.anim.toY - this.anim.fromY) * ease;
    this.clampPosition();
    if (t >= 1) {
      this.anim = null;
    }
  }

  applyTransform(ctx) {
    ctx.translate(this.viewW / 2, this.viewH / 2);
    ctx.scale(this.scale, this.scale);
    ctx.translate(-this.x, -this.y);
  }

  screenToWorld(sx, sy) {
    return {
      x: (sx - this.viewW / 2) / this.scale + this.x,
      y: (sy - this.viewH / 2) / this.scale + this.y,
    };
  }

  worldToScreen(wx, wy) {
    return {
      x: (wx - this.x) * this.scale + this.viewW / 2,
      y: (wy - this.y) * this.scale + this.viewH / 2,
    };
  }

  getVisibleWorldBounds() {
    const { w, h } = this.getVisibleWorldSize();
    return {
      left: this.x - w / 2,
      right: this.x + w / 2,
      top: this.y - h / 2,
      bottom: this.y + h / 2,
      w,
      h,
    };
  }

  isWorldPointVisible(wx, wy, margin = 24) {
    const b = this.getVisibleWorldBounds();
    return wx >= b.left + margin && wx <= b.right - margin && wy >= b.top + margin && wy <= b.bottom - margin;
  }

  snapshot() {
    const b = this.getVisibleWorldBounds();
    return {
      x: Math.round(this.x),
      y: Math.round(this.y),
      scale: Number(this.scale.toFixed(3)),
      district: this.currentDistrict(),
      viewW: Math.round(this.viewW),
      viewH: Math.round(this.viewH),
      visibleW: Math.round(b.w),
      visibleH: Math.round(b.h),
      canPanX: this.canPanX(),
    };
  }
}
