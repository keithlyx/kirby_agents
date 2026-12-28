/* Kirby Agents — Waddle Dee Town sprite loader, dynamic character sheet cache,
   sunny Dream Land fallbacks, and shared 1280x720 outdoor town layout constants */

export const FRAMES = {
  IDLE_FRONT: 0,
  SIT_WORK_A: 1,
  SIT_WORK_B: 2,
  WALK_SIDE_A: 3,
  WALK_SIDE_B: 4,
  DELIVER_CARRY: 5,
  CELEBRATE_HOP: 6,
  REST_SLEEP: 7,
  FAIL_SLUMP: 8,
};

export const SHEET_FRAME_COUNT = 9;
export const DEFAULT_COORDINATOR = {
  id: "kirby",
  displayName: "Kirby",
  portraitUrl: "/assets/cast/kirby/portrait.png",
  sheetUrl: "/assets/cast/kirby/sheet.png",
};

// Outdoor Waddle Dee Town manifest: key -> [path under /assets/town/, logical display width]
const TOWN_MANIFEST = {
  sky_hills_backdrop: ["sky_hills_backdrop.png", 1280],
  grass_tile:         ["grass_tile.png", 96],
  plaza_tile:         ["plaza_tile.png", 96],
  stall_pink:         ["stall_pink.png", 142],
  stall_mint:         ["stall_mint.png", 142],
  stump_stool:        ["stump_stool.png", 44],
  kirby_pavilion:     ["kirby_pavilion.png", 248],
  kirby_cushion:      ["kirby_cushion.png", 64],
  star_pad:           ["star_pad.png", 78],
  cafe_cart:          ["cafe_cart.png", 140],
  picnic_plaza:       ["picnic_plaza.png", 368],
  picnic_blanket:     ["picnic_blanket.png", 58],
  whispy_tree:        ["whispy_tree.png", 112],
  star_lantern_post:  ["star_lantern_post.png", 48],
  town_signpost:      ["town_signpost.png", 56],
  flower_bush:        ["flower_bush.png", 48],
  star_barrel:        ["star_barrel.png", 38],
  festive_banner:     ["festive_banner.png", 264],
};

// Vibrant Dream Land palette used for graceful placeholders if any sprite is still loading
const FALLBACK_COLORS = [
  "#FF9EC4", "#F5A462", "#5F6DC4", "#5891E8", "#F7B27A",
  "#4D79D6", "#64D4C8", "#E6AC5E", "#D69CF0", "#E85D75",
  "#6CE0A8", "#FFE055", "#5AC8FA", "#C78BFF", "#F28D6D",
];

let reducedMotion = false;
if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  reducedMotion = mq.matches;
  const onChange = (ev) => { reducedMotion = !!ev.matches; };
  if (typeof mq.addEventListener === "function") mq.addEventListener("change", onChange);
  else if (typeof mq.addListener === "function") mq.addListener(onChange);
}

export function prefersReducedMotion() {
  return reducedMotion;
}

export function sanitizeAssetUrl(url) {
  if (typeof url !== "string") return "";
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
  if (trimmed.startsWith("data:image/")) return trimmed;
  return "";
}

export function hashString(str) {
  let h = 2166136261;
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function fallbackColorFor(key) {
  return FALLBACK_COLORS[hashString(key) % FALLBACK_COLORS.length];
}

export function fallbackPortraitDataUri(character) {
  const id = character?.id || character?.archetypeId || "kirby-ally";
  const color = fallbackColorFor(id);
  const slotNum = character?.slot != null ? String(character.slot).padStart(2, "0") : "★";
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">` +
    `<rect width="64" height="64" rx="14" fill="#FFF8EE"/>` +
    `<circle cx="32" cy="34" r="20" fill="${color}" stroke="#291D38" stroke-width="3"/>` +
    `<ellipse cx="22" cy="36" rx="4" ry="2.4" fill="#FF6B9D" opacity="0.65"/>` +
    `<ellipse cx="42" cy="36" rx="4" ry="2.4" fill="#FF6B9D" opacity="0.65"/>` +
    `<ellipse cx="26" cy="30" rx="2.6" ry="4.4" fill="#291D38"/>` +
    `<ellipse cx="38" cy="30" rx="2.6" ry="4.4" fill="#291D38"/>` +
    `<circle cx="26.5" cy="28.3" r="1.1" fill="#FFFFFF"/>` +
    `<circle cx="38.5" cy="28.3" r="1.1" fill="#FFFFFF"/>` +
    `<text x="32" y="13" text-anchor="middle" font-family="sans-serif" font-size="10" font-weight="700" fill="#291D38">${slotNum}</text>` +
    `</svg>`;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

/* ===================================================== Town & Sheet Cache */
const townImages = new Map();
const sheetCache = new Map(); // sheetUrl -> { status: 'loading'|'ready'|'error', img, frameW, frameH, promise }
const townReadyListeners = new Set();

export function onTownAssetLoaded(cb) {
  townReadyListeners.add(cb);
  return () => townReadyListeners.delete(cb);
}
export const onRoomAssetLoaded = onTownAssetLoaded;

function notifyTownAssetLoaded() {
  for (const cb of townReadyListeners) {
    try { cb(); } catch { /* ignore */ }
  }
}

export function loadTownSprites() {
  const jobs = Object.entries(TOWN_MANIFEST).map(([name, [file, dw]]) =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const w = dw;
        const h = img.naturalWidth > 0
          ? Math.max(8, Math.round((img.naturalHeight * dw) / img.naturalWidth))
          : dw;
        townImages.set(name, { img, w, h });
        notifyTownAssetLoaded();
        resolve();
      };
      img.onerror = () => {
        resolve();
      };
      img.src = "/assets/town/" + file;
    })
  );
  // Preload Kirby coordinator sheet in parallel (non-blocking)
  loadCharacterSheet(DEFAULT_COORDINATOR.sheetUrl);
  return Promise.all(jobs);
}
export const loadRoomSprites = loadTownSprites;

export function getTownSprite(name) {
  return townImages.get(name) || null;
}
export const getRoomSprite = getTownSprite;

export function loadCharacterSheet(rawUrl) {
  const url = sanitizeAssetUrl(rawUrl);
  if (!url) return null;
  const existing = sheetCache.get(url);
  if (existing) return existing;

  const entry = {
    url,
    status: "loading",
    img: null,
    frameW: 104,
    frameH: 128,
    promise: null,
  };
  sheetCache.set(url, entry);

  entry.promise = new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const natW = img.naturalWidth || 936;
      const natH = img.naturalHeight || 128;
      entry.img = img;
      entry.frameW = Math.max(1, Math.round(natW / SHEET_FRAME_COUNT));
      entry.frameH = Math.max(1, natH);
      entry.status = "ready";
      resolve(entry);
    };
    img.onerror = () => {
      entry.status = "error";
      resolve(entry);
    };
    img.src = url;
  });

  return entry;
}

/** Draw a town sprite anchored at bottom-center (x, yBottom). Returns true if drawn. */
export function drawTownSprite(ctx, name, x, yBottom, opts = {}) {
  const s = townImages.get(name);
  if (!s) return false;
  ctx.save();
  const scale = opts.scale || 1;
  const w = Math.round(s.w * scale);
  const h = Math.round(s.h * scale);
  if (opts.flip) {
    ctx.translate(x, yBottom);
    ctx.scale(-1, 1);
    x = 0;
    yBottom = 0;
  }
  if (opts.rotate) {
    ctx.translate(x, yBottom - h / 2);
    ctx.rotate(opts.rotate);
    ctx.translate(-x, -(yBottom - h / 2));
  }
  if (opts.alpha != null) ctx.globalAlpha = opts.alpha;
  const dx = opts.dx || 0;
  const dy = opts.dy || 0;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(s.img, Math.round(x - w / 2 + dx), Math.round(yBottom - h + dy), w, h);
  ctx.restore();
  return true;
}
export const drawRoomSprite = drawTownSprite;

/** Draw a cute Kirby-styled fallback character if a character sheet hasn't loaded yet */
function drawFallbackCharacter(ctx, frameIdx, x, yBottom, w, h, opts = {}) {
  const bodyColor = fallbackColorFor(opts.fallbackKey || opts.sheetUrl || "kirby");
  const cx = x + (opts.dx || 0);
  const cy = yBottom - h * 0.42 + (opts.dy || 0);
  const r = Math.min(w, h) * 0.34;

  ctx.save();
  if (opts.alpha != null) ctx.globalAlpha = opts.alpha;

  // Ground shadow
  ctx.fillStyle = "rgba(41, 29, 56, 0.16)";
  ctx.beginPath();
  ctx.ellipse(cx, yBottom - 2, r * 0.9, r * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();

  // Shoes
  ctx.fillStyle = "#D93B6E";
  ctx.strokeStyle = "#291D38";
  ctx.lineWidth = 2;
  const stepOff = frameIdx === FRAMES.WALK_SIDE_A ? 3 : frameIdx === FRAMES.WALK_SIDE_B ? -3 : 0;
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.45 + stepOff, yBottom - 5, r * 0.36, r * 0.22, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + r * 0.45 - stepOff, yBottom - 5, r * 0.36, r * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Body
  ctx.fillStyle = bodyColor;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Blush
  ctx.fillStyle = "rgba(236, 92, 155, 0.58)";
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.48, cy + r * 0.12, r * 0.18, r * 0.1, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + r * 0.48, cy + r * 0.12, r * 0.18, r * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eyes based on pose
  ctx.strokeStyle = "#291D38";
  ctx.fillStyle = "#291D38";
  ctx.lineWidth = 2;
  if (frameIdx === FRAMES.REST_SLEEP) {
    ctx.beginPath();
    ctx.arc(cx - r * 0.26, cy - r * 0.05, r * 0.13, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + r * 0.26, cy - r * 0.05, r * 0.13, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  } else if (frameIdx === FRAMES.FAIL_SLUMP) {
    for (const sx of [-1, 1]) {
      const ex = cx + sx * r * 0.26;
      const ey = cy - r * 0.08;
      ctx.beginPath();
      ctx.moveTo(ex - 3, ey - 3); ctx.lineTo(ex + 3, ey + 3);
      ctx.moveTo(ex + 3, ey - 3); ctx.lineTo(ex - 3, ey + 3);
      ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.25, cy - r * 0.12, r * 0.11, r * 0.2, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + r * 0.25, cy - r * 0.12, r * 0.11, r * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(cx - r * 0.23, cy - r * 0.19, r * 0.05, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.27, cy - r * 0.19, r * 0.05, 0, Math.PI * 2);
    ctx.fill();
  }

  // Carrying star scroll accent
  if (frameIdx === FRAMES.DELIVER_CARRY) {
    ctx.fillStyle = "#FFF5D6";
    ctx.strokeStyle = "#8C5A1B";
    ctx.lineWidth = 1.5;
    ctx.fillRect(cx + r * 0.35, cy - r * 0.2, 12, 10);
    ctx.strokeRect(cx + r * 0.35, cy - r * 0.2, 12, 10);
  }

  ctx.restore();
}

/** Draw one frame from a 9-frame horizontal sprite sheet, bottom-center anchored */
export function drawCharacterFrame(ctx, sheetUrl, frameIdx, x, yBottom, opts = {}) {
  const dw = opts.width || 56;
  const dh = Math.round((dw * 128) / 104);
  const clampedFrame = Math.max(0, Math.min(SHEET_FRAME_COUNT - 1, frameIdx | 0));
  const entry = loadCharacterSheet(sheetUrl);

  if (!entry || entry.status !== "ready" || !entry.img) {
    drawFallbackCharacter(ctx, clampedFrame, x, yBottom, dw, dh, { ...opts, sheetUrl });
    return { w: dw, h: dh };
  }

  ctx.save();
  const dx = opts.dx || 0;
  const dy = opts.dy || 0;
  const scaleX = opts.scaleX || 1;
  const scaleY = opts.scaleY || 1;

  if (opts.alpha != null) ctx.globalAlpha = opts.alpha;

  ctx.translate(Math.round(x + dx), Math.round(yBottom + dy));
  if (opts.rotate) ctx.rotate(opts.rotate);
  ctx.scale(opts.flip ? -scaleX : scaleX, scaleY);

  ctx.imageSmoothingEnabled = false;
  const sx = clampedFrame * entry.frameW;
  ctx.drawImage(
    entry.img,
    sx,
    0,
    entry.frameW,
    entry.frameH,
    Math.round(-dw / 2),
    Math.round(-dh),
    dw,
    dh
  );
  ctx.restore();

  return { w: dw, h: dh };
}

/* ==================================== Outdoor Waddle Dee Town 1280x720 Map */
// Engineered for 30 active Star Allies (8 craft stalls + 22 meadow star pads)
// + 16 picnic lawn rest spots + Kirby's Warp Star Pavilion
export const LAYOUT = {
  W: 1280,
  H: 720,
  horizonY: 184,
  wallBottom: 184,

  // Main cobblestone boulevard separating stalls/meadow (left) from Kirby pavilion/picnic lawn (right)
  aisleX: 826,
  corridors: [336, 462, 578, 650, 704],
  door: { x: 826, y: 708 },

  // Upper-right Kirby's Warp Star Delivery Pavilion
  boss: {
    x: 1046,
    pavilionBottom: 314,
    cushionBottom: 282,
    bossBottom: 274,
    headX: 1046,
    headY: 196,
    frontX: 1042,
    frontY: 358,
    inboxX: 948,
    inboxY: 282,
  },

  // Queue slots leading from front of Kirby's Warp Star Pavilion down the cobblestone boulevard
  queueSlots: [
    { x: 1042, y: 358 },
    { x: 974,  y: 362 },
    { x: 904,  y: 362 },
    { x: 834,  y: 374 },
    { x: 834,  y: 422 },
    { x: 834,  y: 470 },
    { x: 834,  y: 518 },
    { x: 834,  y: 566 },
    { x: 834,  y: 614 },
    { x: 834,  y: 662 },
  ],

  // Left/center cobblestone plaza: 8 alternating berry-pink & mint-leaf Waddle Dee Town Craft Stalls
  desks: [
    { x: 162, y: 306, style: "stall_pink" },
    { x: 336, y: 306, style: "stall_mint" },
    { x: 510, y: 306, style: "stall_pink" },
    { x: 684, y: 306, style: "stall_mint" },
    { x: 162, y: 434, style: "stall_mint" },
    { x: 336, y: 434, style: "stall_pink" },
    { x: 510, y: 434, style: "stall_mint" },
    { x: 684, y: 434, style: "stall_pink" },
  ],

  // Lower-left Green Greens Meadow: 22 Star Picnic Mats / Warp Pads (8 + 7 + 7 = 22)
  cloudPads: [
    // Row A (8 pads)
    { x: 78,  y: 544 },
    { x: 172, y: 544 },
    { x: 266, y: 544 },
    { x: 360, y: 544 },
    { x: 454, y: 544 },
    { x: 548, y: 544 },
    { x: 642, y: 544 },
    { x: 736, y: 544 },
    // Row B (7 staggered pads)
    { x: 125, y: 616 },
    { x: 219, y: 616 },
    { x: 313, y: 616 },
    { x: 407, y: 616 },
    { x: 501, y: 616 },
    { x: 595, y: 616 },
    { x: 689, y: 616 },
    // Row C (7 meadow-edge pads)
    { x: 78,  y: 688 },
    { x: 172, y: 688 },
    { x: 266, y: 688 },
    { x: 360, y: 688 },
    { x: 454, y: 688 },
    { x: 548, y: 688 },
    { x: 642, y: 688 },
  ],

  // Lower-right Waddle Dee Café & Circular Star Fountain Picnic Lawn (16 quilted blanket spots)
  picnicPlaza: { x: 1058, y: 702 },
  cafeCart: { x: 1196, y: 474 },
  restSpots: [
    // Waddle Dee Café terrace row (4)
    { x: 890,  y: 478, kind: "blanket" },
    { x: 956,  y: 478, kind: "blanket" },
    { x: 1022, y: 478, kind: "blanket" },
    { x: 1088, y: 478, kind: "blanket" },
    // Picnic lawn row 1 (4)
    { x: 910,  y: 548, kind: "blanket" },
    { x: 992,  y: 548, kind: "blanket" },
    { x: 1074, y: 548, kind: "blanket" },
    { x: 1156, y: 548, kind: "blanket" },
    // Picnic lawn row 2 (4)
    { x: 938,  y: 616, kind: "blanket" },
    { x: 1020, y: 616, kind: "blanket" },
    { x: 1102, y: 616, kind: "blanket" },
    { x: 1184, y: 616, kind: "blanket" },
    // Picnic lawn row 3 (4)
    { x: 910,  y: 684, kind: "blanket" },
    { x: 992,  y: 684, kind: "blanket" },
    { x: 1074, y: 684, kind: "blanket" },
    { x: 1156, y: 684, kind: "blanket" },
  ],

  // Wooden Star Barrels for failed-task paper toss
  trashBins: [
    { x: 888, y: 332 },
    { x: 774, y: 416 },
    { x: 423, y: 326 },
  ],

  // Glowing Wooden Star Lantern Posts lining the sunlit town boulevard border
  starLamps: [
    { x: 256,  y: 204 },
    { x: 616,  y: 204 },
    { x: 844,  y: 204 },
    { x: 1186, y: 204 },
  ],

  // Iconic smiling Whispy Woods apple trees framing the left & right edges of Waddle Dee Town
  whispyTrees: [
    { x: 48,   y: 252 },
    { x: 1234, y: 278 },
  ],

  // Wooden Waddle Dee Town directional signpost near the plaza crossroad
  townSignpost: { x: 776, y: 472 },

  // Hanging Waddle Dee Town festive star pennant garland above the plaza entrance
  festiveBanner: { x: 436, y: 168 },

  // Blooming Dream Land flower bushes dotting the plaza border
  flowerBushes: [
    { x: 110,  y: 208 },
    { x: 766,  y: 206 },
    { x: 902,  y: 206 },
    { x: 1244, y: 344 },
    { x: 34,   y: 464 },
    { x: 1244, y: 696 },
  ],
};
