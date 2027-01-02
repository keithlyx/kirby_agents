/* Kirby Agents — procedural fallback painters used before PNG town sprites finish loading. */

export function drawFallbackSkyHills(ctx, W, horizonY) {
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

export function drawFallbackFestiveBanner(ctx, cx, yBottom) {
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

export function drawFallbackLanternPost(ctx, cx, yBottom) {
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

export function drawFallbackWhispyTree(ctx, cx, yBottom) {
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

export function drawFallbackSignpost(ctx, cx, yBottom) {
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

export function drawFallbackFlowerBush(ctx, cx, yBottom) {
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

export function drawFallbackCafeCart(ctx, cx, yBottom) {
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

export function drawFallbackPicnicPlaza(ctx, cx, yBottom) {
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
