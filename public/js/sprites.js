/* Dreamland Office — sprite loader, dynamic character sheet cache,
   pastel fallbacks, and shared 1280x720 room layout constants */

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
  id: "star-puff",
  displayName: "Star Puff",
  portraitUrl: "/assets/cast/star-puff/portrait.png",
  sheetUrl: "/assets/cast/star-puff/sheet.png",
};

// Room manifest: key -> [path under /assets/room/, logical display width]
const ROOM_MANIFEST = {
  floor_tile:       ["floor_tile.png", 96],
  wall_tile:        ["wall_tile.png", 96],
  window_hills:     ["window_hills.png", 156],
  star_lamp:        ["star_lamp.png", 44],
  desk_pink:        ["desk_pink.png", 136],
  desk_mint:        ["desk_mint.png", 136],
  chair_cloud:      ["chair_cloud.png", 46],
  boss_desk_star:   ["boss_desk_star.png", 236],
  boss_chair:       ["boss_chair.png", 78],
  cushion_meadow:   ["cushion_meadow.png", 58],
  cloud_pad:        ["cloud_pad.png", 74],
  lounge_rug:       ["lounge_rug.png", 356],
  bookshelf_pastel: ["bookshelf_pastel.png", 86],
  potted_starplant: ["potted_starplant.png", 48],
  coffee_bar:       ["coffee_bar.png", 104],
  trash_bin:        ["trash_bin.png", 34],
  banner_dreamland: ["banner_dreamland.png", 214],
};

// Pastel palette used for graceful placeholders if any sprite is still loading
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
  const id = character?.id || character?.archetypeId || "agent";
  const color = fallbackColorFor(id);
  const slotNum = character?.slot != null ? String(character.slot).padStart(2, "0") : "★";
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">` +
    `<rect width="64" height="64" rx="14" fill="#FFF8EE"/>` +
    `<circle cx="32" cy="34" r="20" fill="${color}" stroke="#2B1F3A" stroke-width="3"/>` +
    `<ellipse cx="22" cy="36" rx="4" ry="2.4" fill="#FF6B9D" opacity="0.65"/>` +
    `<ellipse cx="42" cy="36" rx="4" ry="2.4" fill="#FF6B9D" opacity="0.65"/>` +
    `<ellipse cx="26" cy="30" rx="2.6" ry="4.4" fill="#2B1F3A"/>` +
    `<ellipse cx="38" cy="30" rx="2.6" ry="4.4" fill="#2B1F3A"/>` +
    `<circle cx="26.5" cy="28.3" r="1.1" fill="#FFFFFF"/>` +
    `<circle cx="38.5" cy="28.3" r="1.1" fill="#FFFFFF"/>` +
    `<text x="32" y="13" text-anchor="middle" font-family="sans-serif" font-size="10" font-weight="700" fill="#2B1F3A">${slotNum}</text>` +
    `</svg>`;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

/* ===================================================== Room & Sheet Cache */
const roomImages = new Map();
const sheetCache = new Map(); // sheetUrl -> { status: 'loading'|'ready'|'error', img, frameW, frameH, promise }
const roomReadyListeners = new Set();

export function onRoomAssetLoaded(cb) {
  roomReadyListeners.add(cb);
  return () => roomReadyListeners.delete(cb);
}

function notifyRoomAssetLoaded() {
  for (const cb of roomReadyListeners) {
    try { cb(); } catch { /* ignore */ }
  }
}

export function loadRoomSprites() {
  const jobs = Object.entries(ROOM_MANIFEST).map(([name, [file, dw]]) =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const w = dw;
        const h = img.naturalWidth > 0
          ? Math.max(8, Math.round((img.naturalHeight * dw) / img.naturalWidth))
          : dw;
        roomImages.set(name, { img, w, h });
        notifyRoomAssetLoaded();
        resolve();
      };
      img.onerror = () => {
        resolve();
      };
      img.src = "/assets/room/" + file;
    })
  );
  // Preload coordinator sheet in parallel (non-blocking)
  loadCharacterSheet(DEFAULT_COORDINATOR.sheetUrl);
  return Promise.all(jobs);
}

export function getRoomSprite(name) {
  return roomImages.get(name) || null;
}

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

/** Draw a room sprite anchored at bottom-center (x, yBottom). Returns true if drawn. */
export function drawRoomSprite(ctx, name, x, yBottom, opts = {}) {
  const s = roomImages.get(name);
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

/** Draw a cute pastel fallback character if a character sheet hasn't loaded yet */
function drawFallbackCharacter(ctx, frameIdx, x, yBottom, w, h, opts = {}) {
  const bodyColor = fallbackColorFor(opts.fallbackKey || opts.sheetUrl || "puff");
  const cx = x + (opts.dx || 0);
  const cy = yBottom - h * 0.42 + (opts.dy || 0);
  const r = Math.min(w, h) * 0.34;

  ctx.save();
  if (opts.alpha != null) ctx.globalAlpha = opts.alpha;

  // Ground shadow
  ctx.fillStyle = "rgba(43, 31, 58, 0.14)";
  ctx.beginPath();
  ctx.ellipse(cx, yBottom - 2, r * 0.9, r * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();

  // Shoes
  ctx.fillStyle = "#D93B6E";
  ctx.strokeStyle = "#2B1F3A";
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
  ctx.fillStyle = "rgba(232, 93, 154, 0.55)";
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.48, cy + r * 0.12, r * 0.18, r * 0.1, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + r * 0.48, cy + r * 0.12, r * 0.18, r * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eyes based on pose
  ctx.strokeStyle = "#2B1F3A";
  ctx.fillStyle = "#2B1F3A";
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

/* =================================================== Dreamland Room Layout */
// Logical 1280x720 stage engineered for 30 active workers + 16 resting workers + Star Coordinator
export const LAYOUT = {
  W: 1280,
  H: 720,
  wallBottom: 148,

  // Main open vertical aisle separating desks/cloud-pads (left/center) from coordinator/lounge (right)
  aisleX: 816,
  corridors: [336, 470, 566, 640, 700],
  door: { x: 816, y: 706 },

  // Upper-right Star Coordinator zone
  boss: {
    x: 1045,
    chairBottom: 240,
    bossBottom: 240,
    deskBottom: 300,
    headX: 1045,
    headY: 168,
    frontX: 1035,
    frontY: 344,
    inboxX: 958,
    inboxY: 252,
  },

  // Queue slots leading from front of Star Coordinator desk into main vertical aisle
  queueSlots: [
    { x: 1035, y: 344 },
    { x: 966,  y: 350 },
    { x: 896,  y: 350 },
    { x: 830,  y: 364 },
    { x: 830,  y: 412 },
    { x: 830,  y: 460 },
    { x: 830,  y: 508 },
    { x: 830,  y: 556 },
    { x: 830,  y: 604 },
    { x: 830,  y: 652 },
  ],

  // Left/center 8 alternating pink/mint desks (2 rows x 4 cols)
  desks: [
    { x: 130, y: 286, style: "desk_pink" },
    { x: 312, y: 286, style: "desk_mint" },
    { x: 494, y: 286, style: "desk_pink" },
    { x: 676, y: 286, style: "desk_mint" },
    { x: 130, y: 422, style: "desk_mint" },
    { x: 312, y: 422, style: "desk_pink" },
    { x: 494, y: 422, style: "desk_mint" },
    { x: 676, y: 422, style: "desk_pink" },
  ],

  // 22 cloud standby workstation pads (8 + 7 + 7 = 22) -> 8 desks + 22 pads = 30 simultaneous workers
  cloudPads: [
    // Row A (8 pads)
    { x: 80,  y: 530 },
    { x: 176, y: 530 },
    { x: 272, y: 530 },
    { x: 368, y: 530 },
    { x: 464, y: 530 },
    { x: 560, y: 530 },
    { x: 656, y: 530 },
    { x: 752, y: 530 },
    // Row B (7 staggered pads)
    { x: 128, y: 604 },
    { x: 224, y: 604 },
    { x: 320, y: 604 },
    { x: 416, y: 604 },
    { x: 512, y: 604 },
    { x: 608, y: 604 },
    { x: 704, y: 604 },
    // Row C (7 meadow-edge pads)
    { x: 80,  y: 678 },
    { x: 176, y: 678 },
    { x: 272, y: 678 },
    { x: 368, y: 678 },
    { x: 464, y: 678 },
    { x: 560, y: 678 },
    { x: 656, y: 678 },
  ],

  // Lower-right cozy lounge (lounge_rug + cushions + coffee_bar) with 16 distinct rest spots
  loungeRug: { x: 1052, y: 694 },
  coffeeBar: { x: 1206, y: 468 },
  restSpots: [
    // Upper lounge coffee spots (4)
    { x: 906,  y: 468, kind: "coffee" },
    { x: 978,  y: 468, kind: "coffee" },
    { x: 1050, y: 468, kind: "coffee" },
    { x: 1122, y: 468, kind: "coffee" },
    // Meadow cushion row 1 (4)
    { x: 908,  y: 540, kind: "cushion" },
    { x: 988,  y: 540, kind: "cushion" },
    { x: 1068, y: 540, kind: "cushion" },
    { x: 1148, y: 540, kind: "cushion" },
    // Meadow cushion row 2 (4)
    { x: 942,  y: 610, kind: "cushion" },
    { x: 1022, y: 610, kind: "cushion" },
    { x: 1102, y: 610, kind: "cushion" },
    { x: 1182, y: 610, kind: "cushion" },
    // Meadow cushion row 3 (4)
    { x: 908,  y: 680, kind: "cushion" },
    { x: 988,  y: 680, kind: "cushion" },
    { x: 1068, y: 680, kind: "cushion" },
    { x: 1148, y: 680, kind: "cushion" },
  ],

  // Trash bins for failed-task paper toss
  trashBins: [
    { x: 882, y: 318 },
    { x: 774, y: 446 },
    { x: 404, y: 326 },
  ],

  // Star lamp positions for ambient warm glow
  starLamps: [
    { x: 280,  y: 92 },
    { x: 550,  y: 92 },
    { x: 830,  y: 92 },
    { x: 1136, y: 92 },
  ],
};
