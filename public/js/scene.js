/* Kirby Agents — cached offscreen outdoor Waddle Dee Town Plaza & Green Greens Meadow:
   panoramic sky & Green Greens hills with Fountain of Dreams, sunlit cobblestone plaza,
   lush meadow grass with 22 Star Picnic Mats, iconic Whispy Woods trees, star lantern posts,
   festive pennant banner, town signpost, flower bushes, Waddle Dee Café & Star Fountain Picnic Lawn. */

import {
  LAYOUT,
  getTownSprite,
  drawTownSprite,
  onTownAssetLoaded,
  prefersReducedMotion,
} from "./sprites.js";

function drawFallbackSkyHills(ctx, W, horizonY) {
  ctx.save();
  // Bright Dream Land sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
  sky.addColorStop(0, "#75CEFF");
  sky.addColorStop(0.65, "#BCEBFF");
  sky.addColorStop(1, "#E8F9FF");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, horizonY);

  // Fluffy clouds
  ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
  const clouds = [
    [130, 44, 24], [320, 34, 28], [580, 48, 22],
    [820, 36, 26], [1080, 46, 25],
  ];
  for (const [cx, cy, r] of clouds) {
    ctx.beginPath();
    ctx.arc(cx - r * 0.9, cy + 6, r * 0.72, 0, Math.PI * 2);
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.95, cy + 5, r * 0.76, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant Fountain of Dreams silhouette
  ctx.fillStyle = "#FFF1FA";
  ctx.strokeStyle = "#C78BC4";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(674, 92, 52, 52, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#FFD54F";
  ctx.beginPath();
  ctx.arc(700, 82, 9, 0, Math.PI * 2);
  ctx.fill();

  // Checkered Green Greens rolling hills
  const hills = [
    [120, 214, 220, "#6FD06A"],
    [410, 222, 250, "#59C05A"],
    [760, 224, 240, "#6FD06A"],
    [1100, 216, 260, "#56BA57"],
  ];
  for (const [hx, hy, hr, col] of hills) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(hx, hy, hr, Math.PI, 0);
    ctx.fill();
  }
  ctx.restore();
}

function drawFallbackFestiveBanner(ctx, cx, yBottom) {
  const w = 248;
  const yTop = yBottom - 54;
  ctx.save();
  ctx.strokeStyle = "#9A5E3B";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, yTop);
  ctx.quadraticCurveTo(cx, yTop + 26, cx + w / 2, yTop);
  ctx.stroke();

  const colors = ["#FF7EB6", "#FFD644", "#5CE0A8", "#74C8FF", "#FFA966", "#FF7EB6", "#FFD644"];
  for (let i = 0; i < colors.length; i++) {
    const t = (i + 0.5) / colors.length;
    const px = cx - w / 2 + w * t;
    const py = yTop + 13 * Math.sin(Math.PI * t);
    ctx.fillStyle = colors[i];
    ctx.strokeStyle = "#5B3455";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px - 13, py);
    ctx.lineTo(px + 13, py);
    ctx.lineTo(px, py + 24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawFallbackLanternPost(ctx, cx, yBottom) {
  ctx.save();
  ctx.fillStyle = "#8C5A37";
  ctx.strokeStyle = "#4E2E1C";
  ctx.lineWidth = 2;
  ctx.fillRect(cx - 4, yBottom - 68, 8, 68);
  ctx.strokeRect(cx - 4, yBottom - 68, 8, 68);

  ctx.fillStyle = "#FFE169";
  ctx.strokeStyle = "#B87A14";
  ctx.beginPath();
  ctx.arc(cx, yBottom - 70, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawFallbackWhispyTree(ctx, cx, yBottom) {
  ctx.save();
  // Trunk
  ctx.fillStyle = "#9C6644";
  ctx.strokeStyle = "#4E2E1C";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(cx - 24, yBottom - 84, 48, 84, 10);
  ctx.fill();
  ctx.stroke();

  // Friendly Whispy Woods face
  ctx.fillStyle = "#291D38";
  ctx.beginPath();
  ctx.ellipse(cx - 9, yBottom - 54, 3.5, 5.5, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + 9, yBottom - 54, 3.5, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#291D38";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, yBottom - 38, 8, 0.1 * Math.PI, 0.9 * Math.PI);
  ctx.stroke();

  // Lush leafy crown + red apples
  ctx.fillStyle = "#48B55B";
  ctx.strokeStyle = "#246636";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, yBottom - 112, 42, 0, Math.PI * 2);
  ctx.arc(cx - 28, yBottom - 96, 26, 0, Math.PI * 2);
  ctx.arc(cx + 28, yBottom - 96, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#E94A5A";
  for (const [ax, ay] of [[-18, -112], [18, -104], [2, -130]]) {
    ctx.beginPath();
    ctx.arc(cx + ax, yBottom + ay, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFallbackSignpost(ctx, cx, yBottom) {
  ctx.save();
  ctx.fillStyle = "#9A643F";
  ctx.strokeStyle = "#4E2E1C";
  ctx.lineWidth = 2;
  ctx.fillRect(cx - 4, yBottom - 56, 8, 56);
  ctx.strokeRect(cx - 4, yBottom - 56, 8, 56);

  ctx.fillStyle = "#E8B982";
  ctx.beginPath();
  ctx.roundRect(cx - 24, yBottom - 54, 48, 15, 3);
  ctx.roundRect(cx - 20, yBottom - 36, 44, 14, 3);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawFallbackFlowerBush(ctx, cx, yBottom) {
  ctx.save();
  ctx.fillStyle = "#4EB963";
  ctx.strokeStyle = "#256636";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, yBottom - 20, 18, 0, Math.PI * 2);
  ctx.arc(cx - 14, yBottom - 14, 13, 0, Math.PI * 2);
  ctx.arc(cx + 14, yBottom - 14, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const blooms = [[-10, -18, "#FF8CC6"], [8, -24, "#FFE055"], [12, -12, "#FFFFFF"]];
  for (const [bx, by, col] of blooms) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(cx + bx, yBottom + by, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFallbackCafeCart(ctx, cx, yBottom) {
  const w = 128;
  const h = 88;
  const x = cx - w / 2;
  const y = yBottom - h;
  ctx.save();
  ctx.fillStyle = "#FBE5C8";
  ctx.strokeStyle = "#7A4834";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(x + 8, y + 32, w - 16, h - 42, 8);
  ctx.fill();
  ctx.stroke();

  // Striped café awning
  ctx.fillStyle = "#FF86B8";
  ctx.beginPath();
  ctx.roundRect(x, y + 8, w, 26, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#FFFDF8";
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(x + 12 + i * 30, y + 10, 14, 22);
  }
  // Maxim Tomato accent
  ctx.fillStyle = "#E63E4D";
  ctx.beginPath();
  ctx.arc(cx - 16, y + 48, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFallbackPicnicPlaza(ctx, cx, yBottom) {
  const rx = 176;
  const ry = 100;
  const cy = yBottom - ry - 4;
  ctx.save();
  ctx.fillStyle = "#A3E28C";
  ctx.strokeStyle = "#D4B684";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Central Star Fountain
  ctx.fillStyle = "#8EE0FF";
  ctx.strokeStyle = "#E6D2B2";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 42, 24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawFallbackStarPad(ctx, cx, yBottom) {
  ctx.save();
  ctx.fillStyle = "#FFF4CE";
  ctx.strokeStyle = "#E2A62E";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(cx, yBottom - 12, 34, 14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#FFD54F";
  ctx.beginPath();
  ctx.ellipse(cx, yBottom - 12, 16, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawFallbackPicnicBlanket(ctx, cx, yBottom) {
  ctx.save();
  ctx.fillStyle = "#FFE0EE";
  ctx.strokeStyle = "#D46A9A";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(cx - 26, yBottom - 26, 52, 24, 7);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#FFF4C2";
  ctx.fillRect(cx - 18, yBottom - 20, 36, 12);
  ctx.restore();
}

function drawWoodenPlaque(ctx, text, x, y) {
  ctx.save();
  ctx.font = "800 10.5px 'Inter', sans-serif";
  const tw = ctx.measureText(text).width + 20;
  ctx.fillStyle = "#FFF5E2";
  ctx.strokeStyle = "#A97546";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, tw, 19, 6);
  ctx.fill();
  ctx.stroke();

  // Tiny corner wooden nails
  ctx.fillStyle = "#A97546";
  ctx.beginPath();
  ctx.arc(x + 5, y + 9.5, 1.5, 0, Math.PI * 2);
  ctx.arc(x + tw - 5, y + 9.5, 1.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#5B381B";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + 10, y + 10);
  ctx.restore();
}

function buildCobblestonePath(ctx) {
  ctx.beginPath();
  // Upper cobblestone promenade spanning West District, Town Square, and East Sunny Terrace
  ctx.roundRect(36, 192, 1608, 256, 26);
  // Central Town Square courtyard floor framing the 4 core benches, Pavilion, and Star Gate
  ctx.roundRect(622, 194, 436, 404, 24);
  // Central delivery & entrance boulevard extending seamlessly to y=720+ (no bottom grass gap)
  ctx.roundRect(802, 326, 76, 430, 20);
}

function drawPixelStar(ctx, cx, cy, r, fill, stroke = "#3C244D") {
  ctx.save();
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.46;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = cx + Math.cos(angle) * rad;
    const py = cy + Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawTownGate(ctx) {
  const { x: gx, y: gy, leftPostX, rightPostX } = LAYOUT.gate;
  ctx.save();

  // Soft golden cobblestone welcome mat centered between gateposts
  ctx.fillStyle = "#E8C680";
  ctx.strokeStyle = "#8C5D2B";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(gx - 44, gy - 14, 88, 28, 6);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = "rgba(255, 249, 224, 0.72)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(gx - 39, gy - 10, 78, 20, 4);
  ctx.stroke();

  // Wooden fence rails extending left (656..780) and right (900..1024)
  const drawFenceWing = (xStart, xEnd, postXs) => {
    const railH = 7;
    for (const ry of [gy - 30, gy - 15]) {
      ctx.fillStyle = "#C99562";
      ctx.strokeStyle = "#3C244D";
      ctx.lineWidth = 2;
      ctx.fillRect(xStart, ry, xEnd - xStart, railH);
      ctx.strokeRect(xStart, ry, xEnd - xStart, railH);
      ctx.fillStyle = "#E8BC89";
      ctx.fillRect(xStart + 2, ry + 1.5, xEnd - xStart - 4, 2);
    }
    for (const px of postXs) {
      ctx.fillStyle = "#A97142";
      ctx.strokeStyle = "#3C244D";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(px - 5, gy - 36, 10, 36, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#E3B887";
      ctx.fillRect(px - 3, gy - 34, 6, 4);
    }
  };

  drawFenceWing(656, leftPostX - 4, [662, 702, 742]);
  drawFenceWing(rightPostX + 4, 1024, [938, 978, 1018]);

  // Slightly ajar inward picket gate wings (never blocking center view of waiting agent)
  const drawWing = (px, dir) => {
    ctx.save();
    ctx.fillStyle = "#DCAC76";
    ctx.strokeStyle = "#3C244D";
    ctx.lineWidth = 2;
    const x0 = dir > 0 ? px + 4 : px - 18;
    ctx.fillRect(x0, gy - 26, 14, 19);
    ctx.strokeRect(x0, gy - 26, 14, 19);
    ctx.fillStyle = "#F0CA9A";
    ctx.fillRect(x0 + 2, gy - 24, 3, 15);
    ctx.fillRect(x0 + 8, gy - 24, 3, 15);
    ctx.restore();
  };
  drawWing(leftPostX, 1);
  drawWing(rightPostX, -1);

  // Two sturdy gateposts with warm glowing star finials (no low center crossbar)
  for (const px of [leftPostX, rightPostX]) {
    // Ground shadow
    ctx.fillStyle = "rgba(42, 25, 56, 0.22)";
    ctx.beginPath();
    ctx.ellipse(px, gy + 1, 13, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Main post body
    ctx.fillStyle = "#A96E3F";
    ctx.strokeStyle = "#3C244D";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(px - 8, gy - 54, 16, 54, 3);
    ctx.fill();
    ctx.stroke();

    // Sunlit wood highlight strip
    ctx.fillStyle = "#E5BA87";
    ctx.fillRect(px - 5, gy - 50, 4, 46);

    // Top cap beam
    ctx.fillStyle = "#C9925D";
    ctx.beginPath();
    ctx.roundRect(px - 11, gy - 58, 22, 9, 3);
    ctx.fill();
    ctx.stroke();

    // Warm golden star finial
    drawPixelStar(ctx, px, gy - 68, 9.5, "#FFD94A", "#3C244D");
  }

  ctx.restore();
}

export class Scene {
  constructor() {
    this.layer = document.createElement("canvas");
    this.layer.width = LAYOUT.W;
    this.layer.height = LAYOUT.H;
    this.dirty = true;
    this._unsubscribe = onTownAssetLoaded(() => {
      this.dirty = true;
    });
  }

  build() {
    const ctx = this.layer.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    const { W, H, horizonY } = LAYOUT;

    // 1. Lush Green Greens Meadow Grass Base covering entire outdoor ground (y = 184..720)
    const grass = getTownSprite("grass_tile");
    if (grass) {
      for (let y = horizonY, row = 0; y < H; y += grass.h, row++) {
        for (let x = 0, col = 0; x < W; x += grass.w, col++) {
          ctx.save();
          if ((row + col) % 2 === 1) ctx.globalAlpha = 0.96;
          ctx.drawImage(grass.img, x, y, grass.w, grass.h);
          ctx.restore();
        }
      }
    } else {
      ctx.fillStyle = "#88D672";
      ctx.fillRect(0, horizonY, W, H - horizonY);
      ctx.fillStyle = "#7DCB68";
      const tile = 64;
      for (let y = horizonY, r = 0; y < H; y += tile, r++) {
        for (let x = 0, c = 0; x < W; x += tile, c++) {
          if ((r + c) % 2 === 1) ctx.fillRect(x, y, tile, tile);
        }
      }
    }

    // 2. Warm Sunlit Waddle Dee Town Cobblestone Plaza & Central Boulevard
    ctx.save();
    buildCobblestonePath(ctx);
    ctx.lineWidth = 10;
    ctx.strokeStyle = "rgba(63, 98, 47, 0.25)";
    ctx.stroke();

    buildCobblestonePath(ctx);
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#C69F6B";
    ctx.stroke();

    ctx.save();
    buildCobblestonePath(ctx);
    ctx.clip();

    const plaza = getTownSprite("plaza_tile");
    if (plaza) {
      for (let y = horizonY, row = 0; y < H; y += plaza.h, row++) {
        for (let x = 0, col = 0; x < W; x += plaza.w, col++) {
          ctx.save();
          if ((row + col) % 2 === 1) ctx.globalAlpha = 0.97;
          ctx.drawImage(plaza.img, x, y, plaza.w, plaza.h);
          ctx.restore();
        }
      }
    } else {
      ctx.fillStyle = "#F3E1C4";
      ctx.fillRect(0, horizonY, W, H - horizonY);
      ctx.fillStyle = "#EAD3B0";
      for (let y = horizonY; y < H; y += 32) {
        for (let x = 0; x < W; x += 44) {
          ctx.strokeStyle = "#D6B78D";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x + ((y / 32) % 2) * 20, y, 42, 30);
        }
      }
    }
    ctx.restore();
    ctx.restore();

    // Soft cobblestone runner strip down Town Square central path toward the Star Gate
    ctx.save();
    ctx.fillStyle = "rgba(255, 246, 214, 0.34)";
    ctx.fillRect(LAYOUT.aisleX - 24, 326, 48, 324);
    ctx.restore();

    // 3. West Meadow Star Pad border (keeps lush grass visible!)
    ctx.save();
    ctx.fillStyle = "rgba(255, 250, 226, 0.14)";
    ctx.strokeStyle = "rgba(235, 214, 152, 0.78)";
    ctx.lineWidth = 2.5;
    ctx.setLineDash([10, 7]);
    ctx.beginPath();
    ctx.roundRect(24, 474, 598, 232, 22);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 4. Top Panoramic Sky & Green Greens Hills seamlessly mirrored across 1680px
    const skyHills = getTownSprite("sky_hills_backdrop");
    if (skyHills) {
      const img = skyHills.img;
      const sliceW = Math.round((200 / 1280) * img.width);
      // Left mirrored extension (0..200)
      ctx.save();
      ctx.translate(200, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(img, 0, 0, sliceW, img.height, 0, 0, 200, horizonY);
      ctx.restore();
      // Main centered panorama (200..1480)
      ctx.drawImage(img, 200, 0, 1280, horizonY);
      // Right mirrored extension (1480..1680)
      ctx.save();
      ctx.translate(1680, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(img, img.width - sliceW, 0, sliceW, img.height, 0, 0, 200, horizonY);
      ctx.restore();
    } else {
      drawFallbackSkyHills(ctx, W, horizonY);
    }

    // Soft sunlit grassy verge along the horizon line where hills meet town plaza
    ctx.save();
    ctx.fillStyle = "#5CB858";
    ctx.fillRect(0, horizonY - 4, W, 6);
    ctx.fillStyle = "#8BE07B";
    ctx.fillRect(0, horizonY - 4, W, 2);
    ctx.restore();

    // 5. Hanging Festive Banner strung between Town Square upper lantern posts
    ctx.save();
    ctx.strokeStyle = "#8A5636";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(LAYOUT.starLamps[2].x, LAYOUT.starLamps[2].y - 68);
    ctx.quadraticCurveTo(698, 126, LAYOUT.festiveBanner.x - 118, LAYOUT.festiveBanner.y - 44);
    ctx.moveTo(LAYOUT.festiveBanner.x + 118, LAYOUT.festiveBanner.y - 44);
    ctx.quadraticCurveTo(982, 126, LAYOUT.starLamps[3].x, LAYOUT.starLamps[3].y - 68);
    ctx.stroke();
    ctx.restore();

    if (!drawTownSprite(ctx, "festive_banner", LAYOUT.festiveBanner.x, LAYOUT.festiveBanner.y)) {
      drawFallbackFestiveBanner(ctx, LAYOUT.festiveBanner.x, LAYOUT.festiveBanner.y);
    }

    // 6. Glowing Wooden Star Lantern Posts lining the sunny upper boulevard
    for (const lamp of LAYOUT.starLamps) {
      if (!drawTownSprite(ctx, "star_lantern_post", lamp.x, lamp.y)) {
        drawFallbackLanternPost(ctx, lamp.x, lamp.y);
      }
    }

    // 7. Two Iconic Smiling Whispy Woods Apple Trees framing West & East edges
    for (const tree of LAYOUT.whispyTrees) {
      if (!drawTownSprite(ctx, "whispy_tree", tree.x, tree.y)) {
        drawFallbackWhispyTree(ctx, tree.x, tree.y);
      }
    }

    // 8. Blooming Dream Land Flower Bushes dotting the plaza borders
    for (const bush of LAYOUT.flowerBushes) {
      if (!drawTownSprite(ctx, "flower_bush", bush.x, bush.y)) {
        drawFallbackFlowerBush(ctx, bush.x, bush.y);
      }
    }

    // 9. East District: Circular Star Fountain & Picnic Lawn + Waddle Dee Café Cart
    if (!drawTownSprite(ctx, "picnic_plaza", LAYOUT.picnicPlaza.x, LAYOUT.picnicPlaza.y)) {
      drawFallbackPicnicPlaza(ctx, LAYOUT.picnicPlaza.x, LAYOUT.picnicPlaza.y);
    }
    if (!drawTownSprite(ctx, "cafe_cart", LAYOUT.cafeCart.x, LAYOUT.cafeCart.y)) {
      drawFallbackCafeCart(ctx, LAYOUT.cafeCart.x, LAYOUT.cafeCart.y);
    }

    // 10. Wooden Waddle Dee Town Directional Signpost at West/Square crossroad
    if (!drawTownSprite(ctx, "town_signpost", LAYOUT.townSignpost.x, LAYOUT.townSignpost.y)) {
      drawFallbackSignpost(ctx, LAYOUT.townSignpost.x, LAYOUT.townSignpost.y);
    }

    // 11. All 22 Sunlit Star Picnic Mats / Warp Pads (West Meadow + East Terrace)
    for (const pad of LAYOUT.cloudPads) {
      if (!drawTownSprite(ctx, "star_pad", pad.x, pad.y)) {
        drawFallbackStarPad(ctx, pad.x, pad.y);
      }
    }

    // 12. Quilted Star Meadow Blankets for all 16 Waddle Dee Café & Picnic Lawn rest spots
    for (const spot of LAYOUT.restSpots) {
      if (!drawTownSprite(ctx, "picnic_blanket", spot.x, spot.y + 6)) {
        drawFallbackPicnicBlanket(ctx, spot.x, spot.y + 6);
      }
    }

    // 13. Waddle Dee Town Star Gate framing the bottom-center input waiting area
    drawTownGate(ctx);

    // 14. Subtle wooden plaques only in outer districts (keep Town Square uncluttered)
    drawWoodenPlaque(ctx, "MEADOW PADS", 34, 480);
    drawWoodenPlaque(ctx, "WADDLE DEE CAFÉ", 1118, 412);

    this.dirty = false;
  }

  _drawVerticalBleed(ctx, now, viewBounds) {
    if (!viewBounds) return;
    const reduced = prefersReducedMotion();
    const x0 = Math.floor(Math.min(0, viewBounds.left) - 4);
    const x1 = Math.ceil(Math.max(LAYOUT.W, viewBounds.right) + 4);
    const spanW = x1 - x0;

    // Sky bleed above y = 0 for tall/portrait Codex sidebars
    if (viewBounds.top < 0) {
      const topY = Math.floor(viewBounds.top) - 4;
      const skyH = -topY + 2;
      const grad = ctx.createLinearGradient(0, topY, 0, 2);
      grad.addColorStop(0, "#67C1FF");
      grad.addColorStop(1, "#86D4FF");
      ctx.save();
      ctx.fillStyle = grad;
      ctx.fillRect(x0, topY, spanW, skyH);

      // Soft pixel clouds drifting gently in extended sky
      ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
      const drift = reduced ? 0 : (now / 140) % 40;
      const clouds = [
        [720 + drift * 0.4, topY + skyH * 0.42, 18],
        [960 - drift * 0.3, topY + skyH * 0.62, 14],
        [340 + drift * 0.25, topY + skyH * 0.5, 16],
        [1360 - drift * 0.25, topY + skyH * 0.52, 16],
      ];
      for (const [cx, cy, r] of clouds) {
        if (cy > -20) continue;
        ctx.fillRect(Math.round(cx - r * 1.4), Math.round(cy - r * 0.3), Math.round(r * 2.8), Math.round(r * 0.7));
        ctx.fillRect(Math.round(cx - r * 0.9), Math.round(cy - r * 0.75), Math.round(r * 1.8), Math.round(r * 0.6));
      }

      // Tiny twinkling pixel stars
      const stars = [[680, -38], [810, -64], [910, -44], [1005, -72], [280, -48], [1390, -52]];
      for (let i = 0; i < stars.length; i++) {
        const [sx, sy] = stars[i];
        if (sy < topY + 6) continue;
        const a = reduced ? 0.8 : 0.45 + 0.45 * Math.sin(now / 650 + i * 1.9);
        ctx.fillStyle = `rgba(255, 248, 178, ${a.toFixed(2)})`;
        ctx.fillRect(sx - 2, sy - 2, 4, 4);
      }
      ctx.restore();
    }

    // Lush meadow grass bleed + continued cobblestone path below y = 720
    if (viewBounds.bottom > LAYOUT.H) {
      const botY = Math.ceil(viewBounds.bottom) + 4;
      const grass = getTownSprite("grass_tile");
      ctx.save();
      if (grass) {
        for (let y = LAYOUT.H; y < botY; y += grass.h) {
          for (let x = Math.floor(x0 / grass.w) * grass.w; x < x1; x += grass.w) {
            ctx.drawImage(grass.img, x, y, grass.w, grass.h);
          }
        }
      } else {
        ctx.fillStyle = "#88D672";
        ctx.fillRect(x0, LAYOUT.H, spanW, botY - LAYOUT.H);
        ctx.fillStyle = "#7DCB68";
        for (let y = LAYOUT.H; y < botY; y += 64) {
          for (let x = Math.floor(x0 / 64) * 64; x < x1; x += 64) {
            if (((Math.floor(x / 64) + Math.floor(y / 64)) & 1) === 1) {
              ctx.fillRect(x, y, 64, 64);
            }
          }
        }
      }

      // Extended southern cobblestone path leading up to the Star Gate
      const pathX = LAYOUT.aisleX - 38;
      const pathW = 76;
      const pathH = botY - (LAYOUT.H - 12);
      ctx.fillStyle = "#C69F6B";
      ctx.fillRect(pathX - 3, LAYOUT.H - 12, pathW + 6, pathH);
      const plaza = getTownSprite("plaza_tile");
      ctx.save();
      ctx.beginPath();
      ctx.rect(pathX, LAYOUT.H - 12, pathW, pathH);
      ctx.clip();
      if (plaza) {
        for (let y = LAYOUT.H - 12; y < botY; y += plaza.h) {
          ctx.drawImage(plaza.img, pathX, y, plaza.w, plaza.h);
        }
      } else {
        ctx.fillStyle = "#F3E1C4";
        ctx.fillRect(pathX, LAYOUT.H - 12, pathW, pathH);
      }
      ctx.restore();

      // Subtle meadow wildflowers in extended lower grass
      const flowers = [
        [684, 742, "#FFFFFF"], [726, 774, "#FFE055"], [768, 750, "#FF8CC6"],
        [922, 746, "#FFE055"], [966, 782, "#FFFFFF"], [1004, 748, "#FF8CC6"],
        [652, 812, "#FF8CC6"], [944, 834, "#FFE055"], [740, 846, "#FFFFFF"],
      ];
      for (const [fx, fy, col] of flowers) {
        if (fy > botY) continue;
        ctx.fillStyle = col;
        ctx.fillRect(fx - 3, fy - 3, 6, 6);
        ctx.fillStyle = "#FFD54F";
        ctx.fillRect(fx - 1, fy - 1, 2, 2);
      }
      ctx.restore();
    }
  }

  draw(ctx, now, viewBounds = null) {
    if (this.dirty) this.build();
    this._drawVerticalBleed(ctx, now, viewBounds);
    ctx.drawImage(this.layer, 0, 0);

    // Subtle warm radial starlight glow on lantern posts and Star Gate finials
    const reduced = prefersReducedMotion();
    const pulse = reduced ? 0.16 : 0.14 + Math.sin(now / 900) * 0.04;
    ctx.save();
    for (const lamp of LAYOUT.starLamps) {
      const ly = lamp.y - 68;
      const grad = ctx.createRadialGradient(lamp.x, ly, 4, lamp.x, ly, 44);
      grad.addColorStop(0, `rgba(255, 224, 112, ${pulse.toFixed(3)})`);
      grad.addColorStop(1, "rgba(255, 224, 112, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(lamp.x, ly, 44, 0, Math.PI * 2);
      ctx.fill();
    }

    const gatePulse = reduced ? 0.18 : 0.14 + Math.sin(now / 650) * 0.06;
    for (const px of [LAYOUT.gate.leftPostX, LAYOUT.gate.rightPostX]) {
      const py = LAYOUT.gate.y - 68;
      const grad = ctx.createRadialGradient(px, py, 2, px, py, 26);
      grad.addColorStop(0, `rgba(255, 224, 96, ${gatePulse.toFixed(3)})`);
      grad.addColorStop(1, "rgba(255, 224, 96, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, 26, 0, Math.PI * 2);
      ctx.fill();
    }

    // Gentle sunlit shimmer on the Star Fountain centerpiece
    if (!reduced) {
      const fx = LAYOUT.picnicPlaza.x;
      const fy = LAYOUT.picnicPlaza.y - 108;
      const shimmer = 0.25 + Math.sin(now / 520) * 0.18;
      ctx.fillStyle = `rgba(255, 255, 255, ${shimmer.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(fx - 10, fy - 4, 7, 2.5, 0, 0, Math.PI * 2);
      ctx.ellipse(fx + 14, fy + 4, 5, 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
