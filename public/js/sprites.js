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
  const jobs = Object.entries(TOWN_MANIFEST).map(([name, [rawFile, rawDw]]) =>
    new Promise((resolve) => {
      const file = String(rawFile);
      const dw = Number(rawDw);
      const img = new Image();
      img.onload = () => {
        const w = dw;
        const h = img.naturalWidth > 0
          ? Math.max(8, Math.round((img.naturalHeight * dw) / img.naturalWidth))
          : dw;
        townImages.set(name, { img, w, h });
        notifyTownAssetLoaded();
        resolve(undefined);
      };
      img.onerror = () => {
        resolve(undefined);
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

/* ==================================== Outdoor Waddle Dee Town 1680x720 Map */
// Hub-centered 3-district town (West Meadow, Town Square, Café & Lawn)
// Engineered for 30 active Star Allies (8 craft stalls + 22 meadow/terrace pads)
// + 16 picnic lawn rest spots + Kirby's Warp Star Pavilion + Town Input Star Gate
export const LAYOUT = {
  W: 1680,
  H: 720,
  horizonY: 184,
  wallBottom: 184,

  // Navigable districts for same-scale panning
  districts: [
    { id: "west", label: "West", fullLabel: "West Meadow", centerX: 318, centerY: 430, minX: 0, maxX: 610 },
    { id: "square", label: "Square", fullLabel: "Town Square", centerX: 840, centerY: 410, minX: 610, maxX: 1070 },
    { id: "east", label: "Café", fullLabel: "Café & Lawn", centerX: 1362, centerY: 445, minX: 1070, maxX: 1680 },
  ],

  // Main cobblestone boulevard running through Town Square center
  aisleX: 840,
  corridors: [358, 466, 580, 646, 704],
  door: { x: 840, y: 708 },

  // Top-center of Town Square: Kirby's Warp Star Delivery Pavilion
  boss: {
    x: 840,
    pavilionBottom: 304,
    cushionBottom: 272,
    bossBottom: 264,
    headX: 840,
    headY: 186,
    frontX: 840,
    frontY: 344,
    inboxX: 742,
    inboxY: 272,
  },

  // Bottom-center of Town Square: Star Gate where agents wait for user input
  gate: {
    x: 840,
    y: 662,
    leftPostX: 784,
    rightPostX: 896,
  },
  gateSlots: [
    { x: 840, y: 656 },
    { x: 786, y: 676 },
    { x: 894, y: 676 },
    { x: 734, y: 676 },
    { x: 946, y: 676 },
    { x: 840, y: 696 },
  ],

  // Queue slots leading from Kirby's Warp Star Pavilion down the central boulevard
  queueSlots: [
    { x: 840, y: 372 },
    { x: 840, y: 444 },
    { x: 840, y: 516 },
    { x: 840, y: 588 },
    { x: 634, y: 310 },
    { x: 1046, y: 310 },
    { x: 566, y: 310 },
    { x: 1114, y: 310 },
    { x: 634, y: 248 },
    { x: 1046, y: 248 },
  ],

  // 8 alternating berry-pink & mint-leaf Craft Stalls (0-3 centered in Town Square, 4-7 in West District)
  desks: [
    { x: 718, y: 418, style: "stall_pink" },
    { x: 962, y: 418, style: "stall_mint" },
    { x: 718, y: 534, style: "stall_mint" },
    { x: 962, y: 534, style: "stall_pink" },
    { x: 152, y: 312, style: "stall_pink" },
    { x: 336, y: 312, style: "stall_mint" },
    { x: 152, y: 430, style: "stall_mint" },
    { x: 336, y: 430, style: "stall_pink" },
  ],

  // 22 Star Picnic Mats / Warp Pads (16 in West Meadow + 6 on East Sunny Terrace)
  cloudPads: [
    // West Meadow Row A (6 pads)
    { x: 84,  y: 532 },
    { x: 174, y: 532 },
    { x: 264, y: 532 },
    { x: 354, y: 532 },
    { x: 444, y: 532 },
    { x: 534, y: 532 },
    // West Meadow Row B (6 staggered pads)
    { x: 128, y: 608 },
    { x: 218, y: 608 },
    { x: 308, y: 608 },
    { x: 398, y: 608 },
    { x: 488, y: 608 },
    { x: 578, y: 608 },
    // West Meadow Row C (4 meadow-edge pads)
    { x: 174, y: 684 },
    { x: 264, y: 684 },
    { x: 354, y: 684 },
    { x: 444, y: 684 },
    // East Sunny Terrace Row A (3 pads)
    { x: 1144, y: 304 },
    { x: 1244, y: 304 },
    { x: 1344, y: 304 },
    // East Sunny Terrace Row B (3 pads)
    { x: 1144, y: 382 },
    { x: 1244, y: 382 },
    { x: 1344, y: 382 },
  ],

  // East District: Waddle Dee Café & Circular Star Fountain Picnic Lawn (16 quilted blanket spots)
  picnicPlaza: { x: 1364, y: 702 },
  cafeCart: { x: 1528, y: 404 },
  restSpots: [
    // Terrace row (4)
    { x: 1146, y: 474, kind: "blanket" },
    { x: 1256, y: 474, kind: "blanket" },
    { x: 1366, y: 474, kind: "blanket" },
    { x: 1476, y: 474, kind: "blanket" },
    // Picnic lawn row 1 (4)
    { x: 1166, y: 544, kind: "blanket" },
    { x: 1276, y: 544, kind: "blanket" },
    { x: 1386, y: 544, kind: "blanket" },
    { x: 1496, y: 544, kind: "blanket" },
    // Picnic lawn row 2 (4)
    { x: 1176, y: 614, kind: "blanket" },
    { x: 1286, y: 614, kind: "blanket" },
    { x: 1396, y: 614, kind: "blanket" },
    { x: 1506, y: 614, kind: "blanket" },
    // Picnic lawn row 3 (4)
    { x: 1156, y: 682, kind: "blanket" },
    { x: 1266, y: 682, kind: "blanket" },
    { x: 1376, y: 682, kind: "blanket" },
    { x: 1486, y: 682, kind: "blanket" },
  ],

  // Wooden Star Barrels for failed-task paper toss
  trashBins: [
    { x: 594, y: 356 },
    { x: 1086, y: 356 },
    { x: 452, y: 434 },
  ],

  // Glowing Wooden Star Lantern Posts lining the sunlit town boulevard border
  starLamps: [
    { x: 244,  y: 204 },
    { x: 584,  y: 204 },
    { x: 676,  y: 204 },
    { x: 1004, y: 204 },
    { x: 1100, y: 204 },
    { x: 1480, y: 204 },
  ],

  // Iconic smiling Whispy Woods apple trees framing the left & right edges of Waddle Dee Town
  whispyTrees: [
    { x: 46,   y: 256 },
    { x: 1632, y: 274 },
  ],

  // Wooden Waddle Dee Town directional signpost near the West/Square crossroad
  townSignpost: { x: 588, y: 470 },

  // Hanging Waddle Dee Town festive star pennant garland above Kirby's Pavilion
  festiveBanner: { x: 840, y: 168 },

  // Blooming Dream Land flower bushes dotting the plaza border
  flowerBushes: [
    { x: 112,  y: 208 },
    { x: 492,  y: 208 },
    { x: 1218, y: 208 },
    { x: 1618, y: 350 },
    { x: 34,   y: 468 },
    { x: 1628, y: 688 },
  ],
};
