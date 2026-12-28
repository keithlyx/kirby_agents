/* Dreamland Office — cached offscreen static backdrop:
   warm pastel floor, wall, 3 rolling-hills windows, banner, glowing star lamps,
   bookshelves, potted star-plants, coffee bar, lounge rug, and cloud pads. */

import {
  LAYOUT,
  getRoomSprite,
  drawRoomSprite,
  onRoomAssetLoaded,
  prefersReducedMotion,
} from "./sprites.js";

function drawFallbackWindow(ctx, cx, yBottom) {
  const w = 148;
  const h = 92;
  const x = cx - w / 2;
  const y = yBottom - h;

  ctx.save();
  // Sky gradient
  const sky = ctx.createLinearGradient(x, y, x, y + h);
  sky.addColorStop(0, "#AEE4FF");
  sky.addColorStop(1, "#E5F7FF");
  ctx.fillStyle = sky;
  ctx.fillRect(x, y, w, h);

  // Fluffy cloud
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.arc(x + 38, y + 26, 12, 0, Math.PI * 2);
  ctx.arc(x + 52, y + 22, 15, 0, Math.PI * 2);
  ctx.arc(x + 68, y + 26, 11, 0, Math.PI * 2);
  ctx.fill();

  // Rolling Dreamland green hills
  ctx.fillStyle = "#7FD68A";
  ctx.beginPath();
  ctx.arc(x + 36, y + h + 10, 56, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = "#5CC475";
  ctx.beginPath();
  ctx.arc(x + 114, y + h + 16, 62, Math.PI, 0);
  ctx.fill();

  // Frame
  ctx.strokeStyle = "#B680A6";
  ctx.lineWidth = 4;
  ctx.strokeRect(x, y, w, h);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, y); ctx.lineTo(cx, y + h);
  ctx.moveTo(x, y + h * 0.52); ctx.lineTo(x + w, y + h * 0.52);
  ctx.stroke();
  ctx.restore();
}

function drawFallbackBanner(ctx, cx, yBottom) {
  const w = 204;
  const h = 58;
  const x = cx - w / 2;
  const y = yBottom - h;
  ctx.save();
  ctx.fillStyle = "#FFF0F7";
  ctx.strokeStyle = "#D45D94";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#2B1F3A";
  ctx.font = "800 14px 'Inter', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("★ DREAMLAND OFFICE ★", cx, y + h / 2 + 1);
  ctx.restore();
}

function drawFallbackLamp(ctx, cx, yBottom) {
  ctx.save();
  ctx.strokeStyle = "#9D6E8F";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, 0);
  ctx.lineTo(cx, yBottom - 22);
  ctx.stroke();

  ctx.fillStyle = "#FFD75E";
  ctx.strokeStyle = "#B87A14";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, yBottom - 14, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawFallbackBookshelf(ctx, cx, yBottom) {
  const w = 82;
  const h = 100;
  const x = cx - w / 2;
  const y = yBottom - h;
  ctx.save();
  ctx.fillStyle = "#F4DFC8";
  ctx.strokeStyle = "#8C657C";
  ctx.lineWidth = 2.5;
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);
  const bookColors = ["#FF9EC4", "#7CD9B4", "#FFD56B", "#9AC8FF", "#CFA6FF"];
  for (let row = 0; row < 3; row++) {
    const sy = y + 12 + row * 28;
    ctx.fillStyle = "#D9B99B";
    ctx.fillRect(x + 4, sy + 18, w - 8, 4);
    for (let b = 0; b < 5; b++) {
      ctx.fillStyle = bookColors[(row * 3 + b) % bookColors.length];
      ctx.fillRect(x + 8 + b * 13, sy + 2, 10, 16);
    }
  }
  ctx.restore();
}

function drawFallbackPlant(ctx, cx, yBottom) {
  ctx.save();
  ctx.fillStyle = "#E88FA9";
  ctx.strokeStyle = "#5D3B56";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(cx - 14, yBottom - 22, 28, 22, 4);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#5EC486";
  ctx.beginPath();
  ctx.arc(cx, yBottom - 34, 14, 0, Math.PI * 2);
  ctx.arc(cx - 10, yBottom - 28, 10, 0, Math.PI * 2);
  ctx.arc(cx + 10, yBottom - 28, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawFallbackCoffeeBar(ctx, cx, yBottom) {
  const w = 96;
  const h = 76;
  const x = cx - w / 2;
  const y = yBottom - h;
  ctx.save();
  ctx.fillStyle = "#FBE9D7";
  ctx.strokeStyle = "#7D5470";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#F5A3C7";
  ctx.fillRect(x + 4, y + 4, w - 8, 14);
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(x + 14, y - 16, 22, 20);
  ctx.strokeRect(x + 14, y - 16, 22, 20);
  ctx.restore();
}

function drawFallbackRug(ctx, cx, yBottom) {
  const w = 344;
  const h = 236;
  const x = cx - w / 2;
  const y = yBottom - h;
  ctx.save();
  ctx.fillStyle = "#FCE7F2";
  ctx.strokeStyle = "#E49AC0";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 26);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = "#F7C278";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x + 12, y + 12, w - 24, h - 24, 18);
  ctx.stroke();
  ctx.restore();
}

export function drawFallbackCloudPad(ctx, cx, yBottom) {
  ctx.save();
  ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
  ctx.strokeStyle = "#B9D7F0";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(cx, yBottom - 8, 30, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#EEF7FF";
  ctx.beginPath();
  ctx.ellipse(cx - 12, yBottom - 11, 13, 6, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + 12, yBottom - 11, 13, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawFallbackCushion(ctx, cx, yBottom) {
  ctx.save();
  ctx.fillStyle = "#B6EBD4";
  ctx.strokeStyle = "#4C8C72";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(cx, yBottom - 9, 25, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#D8F7E8";
  ctx.beginPath();
  ctx.ellipse(cx - 3, yBottom - 11, 14, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export class Scene {
  constructor() {
    this.layer = document.createElement("canvas");
    this.layer.width = LAYOUT.W;
    this.layer.height = LAYOUT.H;
    this.dirty = true;
    this._unsubscribe = onRoomAssetLoaded(() => {
      this.dirty = true;
    });
  }

  build() {
    const ctx = this.layer.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    const { W, H, wallBottom } = LAYOUT;

    // 1. Floor: warm pastel tiles with subtle checkerboard variation
    const ft = getRoomSprite("floor_tile");
    if (ft) {
      for (let y = wallBottom, row = 0; y < H; y += ft.h, row++) {
        for (let x = 0, col = 0; x < W; x += ft.w, col++) {
          ctx.save();
          if ((row + col) % 2 === 1) ctx.globalAlpha = 0.95;
          ctx.drawImage(ft.img, x, y, ft.w, ft.h);
          ctx.restore();
        }
      }
    } else {
      ctx.fillStyle = "#F9EFE2";
      ctx.fillRect(0, wallBottom, W, H - wallBottom);
      ctx.fillStyle = "#F3E5D5";
      const tile = 64;
      for (let y = wallBottom, r = 0; y < H; y += tile, r++) {
        for (let x = 0, c = 0; x < W; x += tile, c++) {
          if ((r + c) % 2 === 1) ctx.fillRect(x, y, tile, tile);
        }
      }
    }

    // Soft pastel zone accents on the floor so workspace / meadow / coordinator / lounge read clearly
    ctx.save();
    // Coordinator star carpet accent (upper right)
    ctx.fillStyle = "rgba(255, 224, 240, 0.45)";
    ctx.strokeStyle = "rgba(232, 93, 154, 0.28)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(896, 174, 296, 146, 22);
    ctx.fill();
    ctx.stroke();

    // Soft meadow cloud-pad zone mat (lower left/center)
    ctx.fillStyle = "rgba(214, 244, 228, 0.34)";
    ctx.strokeStyle = "rgba(40, 169, 121, 0.24)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(30, 488, 766, 214, 24);
    ctx.fill();
    ctx.stroke();

    // Subtle aisle runner guide
    ctx.fillStyle = "rgba(255, 246, 224, 0.38)";
    ctx.fillRect(LAYOUT.aisleX - 20, wallBottom + 6, 40, H - wallBottom - 10);
    ctx.restore();

    // 2. Upper Wall
    const wt = getRoomSprite("wall_tile");
    if (wt) {
      for (let x = 0; x < W; x += wt.w) {
        ctx.drawImage(wt.img, x, 0, wt.w, wallBottom - 12);
      }
    } else {
      const wallGrad = ctx.createLinearGradient(0, 0, 0, wallBottom - 12);
      wallGrad.addColorStop(0, "#FFEBF4");
      wallGrad.addColorStop(1, "#FDF5EA");
      ctx.fillStyle = wallGrad;
      ctx.fillRect(0, 0, W, wallBottom - 12);
    }

    // Pastel wainscoting trim & baseboard
    ctx.fillStyle = "#E6C7DA";
    ctx.fillRect(0, wallBottom - 14, W, 14);
    ctx.fillStyle = "#F7DFEC";
    ctx.fillRect(0, wallBottom - 14, W, 3);
    ctx.fillStyle = "#B98EA8";
    ctx.fillRect(0, wallBottom - 2, W, 2);

    // 3. Wall Decor — 3 scenic rolling-hills windows + Dreamland banner + star lamps
    for (const wx of [150, 415, 975]) {
      if (!drawRoomSprite(ctx, "window_hills", wx, 130)) {
        drawFallbackWindow(ctx, wx, 130);
      }
    }
    if (!drawRoomSprite(ctx, "banner_dreamland", 695, 118)) {
      drawFallbackBanner(ctx, 695, 118);
    }
    for (const lamp of LAYOUT.starLamps) {
      if (!drawRoomSprite(ctx, "star_lamp", lamp.x, lamp.y)) {
        drawFallbackLamp(ctx, lamp.x, lamp.y);
      }
    }

    // 4. Lounge rug under lower-right cozy rest corner
    if (!drawRoomSprite(ctx, "lounge_rug", LAYOUT.loungeRug.x, LAYOUT.loungeRug.y)) {
      drawFallbackRug(ctx, LAYOUT.loungeRug.x, LAYOUT.loungeRug.y);
    }

    // 5. Static wall-adjacent furniture (bookshelves, potted star-plants, coffee bar)
    if (!drawRoomSprite(ctx, "bookshelf_pastel", 50, 212)) {
      drawFallbackBookshelf(ctx, 50, 212);
    }
    if (!drawRoomSprite(ctx, "bookshelf_pastel", 1226, 220)) {
      drawFallbackBookshelf(ctx, 1226, 220);
    }
    for (const [px, py] of [[276, 186], [826, 186], [1238, 344], [42, 698]]) {
      if (!drawRoomSprite(ctx, "potted_starplant", px, py)) {
        drawFallbackPlant(ctx, px, py);
      }
    }
    if (!drawRoomSprite(ctx, "coffee_bar", LAYOUT.coffeeBar.x, LAYOUT.coffeeBar.y)) {
      drawFallbackCoffeeBar(ctx, LAYOUT.coffeeBar.x, LAYOUT.coffeeBar.y);
    }

    // 6. All 22 cloud standby workstation pads (drawn flat on the meadow floor)
    for (const pad of LAYOUT.cloudPads) {
      if (!drawRoomSprite(ctx, "cloud_pad", pad.x, pad.y)) {
        drawFallbackCloudPad(ctx, pad.x, pad.y);
      }
    }

    // 7. Meadow cushions for cushion-type rest spots
    for (const spot of LAYOUT.restSpots) {
      if (spot.kind === "cushion") {
        if (!drawRoomSprite(ctx, "cushion_meadow", spot.x, spot.y + 4)) {
          drawFallbackCushion(ctx, spot.x, spot.y + 4);
        }
      }
    }

    // 8. Subtle zone labels on floor edges
    ctx.save();
    ctx.font = "700 11px 'Inter', sans-serif";
    ctx.fillStyle = "rgba(90, 73, 109, 0.65)";
    ctx.fillText("MEADOW CLOUD PADS (22)", 44, 504);
    ctx.fillText("COZY LOUNGE (16)", 896, 424);
    ctx.restore();

    this.dirty = false;
  }

  draw(ctx, now) {
    if (this.dirty) this.build();
    ctx.drawImage(this.layer, 0, 0);

    // Subtle warm radial glow on star lamps (static if prefers-reduced-motion)
    const pulse = prefersReducedMotion() ? 0.16 : 0.14 + Math.sin(now / 900) * 0.04;
    ctx.save();
    for (const lamp of LAYOUT.starLamps) {
      const grad = ctx.createRadialGradient(lamp.x, lamp.y - 16, 4, lamp.x, lamp.y - 16, 48);
      grad.addColorStop(0, `rgba(255, 224, 112, ${pulse.toFixed(3)})`);
      grad.addColorStop(1, "rgba(255, 224, 112, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y - 16, 48, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
