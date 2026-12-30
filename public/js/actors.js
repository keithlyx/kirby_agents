/* Kirby Agents — dynamic outdoor Waddle Dee Town actors (Star Allies & Kirby),
   L-shaped cobblestone pathfinding, 9-frame sprite sheet animation,
   1.1s celebrate_hop with star sparkles, star-barrel paper-toss, stalled clock alert,
   and 30-workstation (8 craft stalls + 22 meadow star pads) + 16-picnic-lawn spatial director. */

import {
  FRAMES,
  LAYOUT,
  DEFAULT_COORDINATOR,
  getTownSprite,
  drawTownSprite,
  drawCharacterFrame,
  loadCharacterSheet,
  prefersReducedMotion,
  hashString,
} from "./sprites.js";
import { BUBBLE, CloudBubble, CoordinatorBubble } from "./bubbles.js";

const WALK_SPEED = 165;          // px/s
const WALK_FRAME_MS = 155;       // walk step flip
const TYPE_FRAME_MS = 280;       // work pose toggle
const PRESENT_MS = 1250;         // presenting star scroll to Kirby
const CELEBRATE_MS = 1100;       // 1.1s joyful celebrate_hop
const THROW_MS = 650;            // crumpled paper arc duration
const ZZZ_MS = 950;              // floating Z spawn interval
const MAX_HISTORY_ENTRIES = 200;
const MAX_HISTORY_CHARS = 2400;

const SPARKLE_COLORS = ["#FFD54F", "#FF8FC0", "#5CE0AE", "#80D8FF", "#FFF6B8"];

function nearestCorridor(y) {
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

function drawFallbackStall(ctx, style, cx, yBottom) {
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

function drawFallbackStumpStool(ctx, cx, yBottom) {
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

function drawFallbackKirbyCushion(ctx, cx, yBottom) {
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

function drawFallbackKirbyPavilion(ctx, cx, yBottom) {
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

function drawFallbackStarBarrel(ctx, cx, yBottom) {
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

function drawStarShape(ctx, cx, cy, outerR, innerR, color) {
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

function drawStalledBadge(ctx, x, y, now) {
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

function drawApprovalBadge(ctx, x, y, now) {
  const pulse = prefersReducedMotion() ? 1 : 0.92 + Math.sin(now / 180) * 0.14;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(pulse, pulse);

  ctx.fillStyle = "#FFF0B8";
  ctx.strokeStyle = "#9A1E2A";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(-12, -12, 24, 24, 5);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#8F1722";
  ctx.font = "900 13px ui-monospace, Menlo, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("✋", 0, 1);
  ctx.restore();
}

export class Worker {
  constructor(office, id, name, character, deskIdx, padIdx) {
    this.office = office;
    this.id = id;
    this.name = String(name || id);
    this.character = this._normalizeCharacter(character);
    this.deskIdx = deskIdx;
    this.desk = deskIdx >= 0 ? LAYOUT.desks[deskIdx] : null;
    this.padIdx = padIdx;
    this.pad = padIdx >= 0 ? LAYOUT.cloudPads[padIdx] : null;
    this.restSpot = null;

    this.state = "spawning";
    this.x = LAYOUT.door.x;
    this.y = LAYOUT.door.y;
    this.waypoints = [];
    this.facing = 1; // 1 right, -1 left
    this.alpha = 0.25;

    this.bubble = new CloudBubble();
    this.task = "";
    this.history = [];
    this.lastOutputAt = performance.now();

    // Practical telemetry fields
    this.activity = "thinking";
    this.harness = "codex";
    this.project = "";
    this.needsApproval = false;
    this.approvalPrompt = "";
    this.lastTool = "";
    this.lastError = "";
    this.sessionPath = null;
    this.resumeCommand = "";
    this.tokens = { input: 0, output: 0, cached: 0, total: 0, contextLimit: 128000, estimated: false };
    this.filesTouched = [];
    this.spawnedAt = Date.now();
    this.completedAt = null;

    this.bobT = Math.random() * 1200;
    this.walkFrame = 0;
    this.lastWalkFrame = 0;
    this.typeFrame = 0;
    this.lastTypeFrame = 0;

    this.presentUntil = 0;
    this.celebrateStart = 0;
    this.celebrateUntil = 0;
    this.sparkles = [];
    this.zzz = [];
    this.lastZzz = 0;
    this.throwAnim = null;
    this.bin = null;

    // Preload this character's 9-frame pose sheet on demand
    if (this.character.sheetUrl) {
      loadCharacterSheet(this.character.sheetUrl);
    }

    const home = this.workstationStandPoint();
    this.waypoints = this.pathTo(home.x, home.y);
  }

  _normalizeCharacter(ch) {
    const raw = ch && typeof ch === "object" ? ch : {};
    const id = raw.id || raw.archetypeId || "bandana-waddle-dee";
    const slot = Number.isFinite(Number(raw.slot)) ? Number(raw.slot) : 0;
    const displayName = raw.displayName || id;
    const badge = raw.badge || (slot > 0 ? `#${String(slot).padStart(2, "0")}` : "#00");
    return {
      slot,
      tier: raw.tier || 1,
      id,
      displayName,
      paletteId: raw.paletteId || "default",
      badge,
      portraitUrl: raw.portraitUrl || `/assets/cast/${id}/portrait.png`,
      sheetUrl: raw.sheetUrl || `/assets/cast/${id}/sheet.png`,
    };
  }

  updateCharacter(ch) {
    if (!ch || typeof ch !== "object") return;
    this.character = this._normalizeCharacter(ch);
    if (this.character.sheetUrl) {
      loadCharacterSheet(this.character.sheetUrl);
    }
  }

  workstationStandPoint() {
    if (this.desk) {
      return { x: this.desk.x - 28, y: this.desk.y + 12 };
    }
    if (this.pad) {
      return { x: this.pad.x, y: this.pad.y - 6 };
    }
    // Beyond 30 active workers: deterministic non-overlapping Green Greens meadow edge spot
    const h = hashString(this.id);
    const col = h % 12;
    const row = Math.floor(h / 12) % 2;
    return {
      x: 78 + col * 58,
      y: 700 - row * 22,
    };
  }

  /* ---------- L-shaped pathfinding along Waddle Dee Town paths ------ */
  pathTo(tx, ty) {
    const pts = [];
    const aisleX = LAYOUT.aisleX;
    const startCorr = nearestCorridor(this.y);
    const endCorr = nearestCorridor(ty);

    // Move out of current stall/meadow lane into nearest corridor, then to cobblestone boulevard
    if (Math.abs(this.x - aisleX) > 36) {
      if (Math.abs(this.y - startCorr) > 8) {
        pts.push({ x: this.x, y: startCorr });
      }
      pts.push({ x: aisleX, y: startCorr });
    }
    // Travel along the main cobblestone boulevard to the target corridor
    if (Math.abs(endCorr - startCorr) > 8 || pts.length === 0) {
      pts.push({ x: aisleX, y: endCorr });
    }
    // Walk horizontally to target x, then settle into exact y
    if (Math.abs(tx - aisleX) > 8) {
      pts.push({ x: tx, y: endCorr });
    }
    pts.push({ x: tx, y: ty });
    return pts;
  }

  moveStep(now, dt) {
    if (!this.waypoints.length) return false;
    const tgt = this.waypoints[0];
    const dx = tgt.x - this.x;
    const dy = tgt.y - this.y;
    const dist = Math.hypot(dx, dy);
    const step = (WALK_SPEED * dt) / 1000;
    if (dist <= step) {
      this.x = tgt.x;
      this.y = tgt.y;
      this.waypoints.shift();
      return this.waypoints.length > 0;
    }
    this.x += (dx / dist) * step;
    this.y += (dy / dist) * step;
    if (Math.abs(dx) > 1.5) this.facing = dx >= 0 ? 1 : -1;
    if (now - this.lastWalkFrame > WALK_FRAME_MS) {
      this.walkFrame ^= 1;
      this.lastWalkFrame = now;
    }
    return true;
  }

  /* ---------- data & server-driven state transitions ---------------- */
  setText(text, now = performance.now()) {
    const clean = String(text || "").trim();
    if (clean) {
      this.bubble.setText(clean);
      this.lastOutputAt = now;
    }
  }

  setTask(task) {
    this.task = String(task || "").trim();
  }

  setHistory(history) {
    if (!Array.isArray(history)) {
      this.history = [];
      return;
    }
    const clean = history
      .map((entry) => String(entry || "").replace(/\r/g, "").trim().slice(0, MAX_HISTORY_CHARS))
      .filter(Boolean);
    this.history = clean.slice(-MAX_HISTORY_ENTRIES);
  }

  appendProgress(text, now = performance.now()) {
    const clean = String(text || "").replace(/\r/g, "").trim().slice(0, MAX_HISTORY_CHARS);
    if (!clean) return false;
    this.history.push(clean);
    if (this.history.length > MAX_HISTORY_ENTRIES) {
      this.history.splice(0, this.history.length - MAX_HISTORY_ENTRIES);
    }
    this.lastOutputAt = now;
    return true;
  }

  applyTelemetry(data) {
    if (!data || typeof data !== "object") return;
    if (data.activity) this.activity = String(data.activity);
    if (data.harness) this.harness = String(data.harness);
    if (data.lastTool !== undefined) this.lastTool = String(data.lastTool || "");
    if (data.lastError !== undefined) this.lastError = String(data.lastError || "");
    if (data.sessionPath !== undefined) this.sessionPath = data.sessionPath || null;
    if (data.resumeCommand !== undefined) this.resumeCommand = String(data.resumeCommand || "");
    if (Number.isFinite(Number(data.spawnedAt))) this.spawnedAt = Number(data.spawnedAt);
    if (data.completedAt === null || Number.isFinite(Number(data.completedAt))) {
      this.completedAt = data.completedAt === null ? null : Number(data.completedAt);
    }
    if (data.tokens && typeof data.tokens === "object") {
      this.tokens = {
        input: Number(data.tokens.input) || 0,
        output: Number(data.tokens.output) || 0,
        cached: Number(data.tokens.cached) || 0,
        total: Number(data.tokens.total) || 0,
        contextLimit: Number(data.tokens.contextLimit) || 128000,
        estimated: Boolean(data.tokens.estimated),
      };
    }
    if (Array.isArray(data.filesTouched)) {
      this.filesTouched = data.filesTouched.filter((f) => typeof f === "string" && f);
    }
    if (data.project !== undefined) {
      this.project = String(data.project || "");
    }
    if (data.needsApproval !== undefined) {
      this.needsApproval = Boolean(data.needsApproval);
    }
    if (data.approvalPrompt !== undefined) {
      this.approvalPrompt = String(data.approvalPrompt || "");
    }
  }

  recoverIfStalled() {
    if (this.state === "stalled") {
      this.state = "working";
      this.bubble.mood = "normal";
      return true;
    }
    return false;
  }

  onStalled() {
    if (["stalled", "delivering", "celebrating", "rest_walk", "resting", "failed", "failed_back", "failed_idle"].includes(this.state)) {
      return;
    }
    this.state = "stalled";
    this.bubble.mood = "stalled";
    if (!this.bubble.text) {
      this.bubble.setText("Stalled — waiting for output…");
    }
  }

  onCompleted(now) {
    if (["delivering", "celebrating", "rest_walk", "resting", "failed", "failed_back", "failed_idle"].includes(this.state)) return;
    this.bubble.mood = "normal";
    this.state = "delivering";
    this.presentUntil = 0;
    this.waypoints = this.pathTo(LAYOUT.queueSlots[0].x, LAYOUT.queueSlots[0].y);
    if (!this.office.deliveryQueue.includes(this.id)) {
      this.office.deliveryQueue.push(this.id);
    }
    this.lastOutputAt = now;
  }

  onRecalled() {
    if (this.state === "working" && this.waypoints.length === 0) return;
    const qi = this.office.deliveryQueue.indexOf(this.id);
    if (qi >= 0) this.office.deliveryQueue.splice(qi, 1);
    this.presentUntil = 0;
    this.celebrateUntil = 0;
    this.throwAnim = null;
    this.bubble.mood = "normal";
    this.office.releaseRestSpot(this.id);
    this.restSpot = null;
    this.office.ensureWorkstation(this);
    this.state = "recalled";
    const home = this.workstationStandPoint();
    this.waypoints = this.pathTo(home.x, home.y);
  }

  onFailed(now) {
    if (this.state === "failed" || this.state === "failed_back" || this.state === "failed_idle") return;
    const qi = this.office.deliveryQueue.indexOf(this.id);
    if (qi >= 0) this.office.deliveryQueue.splice(qi, 1);
    this.presentUntil = 0;
    this.celebrateUntil = 0;
    this.throwAnim = null;
    this.office.releaseRestSpot(this.id);
    this.restSpot = null;
    this.office.ensureWorkstation(this);
    this.state = "failed";

    // Pick nearest wooden star barrel
    let bin = LAYOUT.trashBins[0];
    let bestD = Math.hypot(bin.x - this.x, bin.y - this.y);
    for (const candidate of LAYOUT.trashBins) {
      const d = Math.hypot(candidate.x - this.x, candidate.y - this.y);
      if (d < bestD) {
        bestD = d;
        bin = candidate;
      }
    }
    this.bin = bin;
    this.waypoints = this.pathTo(bin.x - 24, bin.y + 8);
    this.bubble.mood = "error";
    if (!this.bubble.text) this.bubble.setText("Task failed!");
    this.lastOutputAt = now;
  }

  _spawnCelebrationSparkles(now) {
    this.sparkles = [];
    const count = prefersReducedMotion() ? 4 : 11;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const speed = 26 + Math.random() * 34;
      this.sparkles.push({
        x: this.x + (Math.random() - 0.5) * 18,
        y: this.y - 42 + (Math.random() - 0.5) * 12,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 36,
        size: 4 + Math.random() * 3.5,
        color: SPARKLE_COLORS[i % SPARKLE_COLORS.length],
        born: now + Math.random() * 180,
        life: 650 + Math.random() * 450,
      });
    }
  }

  /* ---------- per-frame update -------------------------------------- */
  update(now, dt) {
    this.bubble.update(now);

    // Update celebration sparkles
    if (this.sparkles.length) {
      for (const sp of this.sparkles) {
        if (now < sp.born) continue;
        sp.x += (sp.vx * dt) / 1000;
        sp.y += (sp.vy * dt) / 1000;
        sp.vy += (48 * dt) / 1000;
      }
      this.sparkles = this.sparkles.filter((sp) => now - sp.born < sp.life);
    }

    switch (this.state) {
      case "spawning": {
        this.alpha = Math.min(1, this.alpha + dt / 420);
        if (!this.moveStep(now, dt)) {
          this.alpha = 1;
          this.state = "working";
        }
        break;
      }

      case "working": {
        this.alpha = 1;
        this.bobT += dt;
        if (this.waypoints.length) {
          this.moveStep(now, dt);
        } else if (!prefersReducedMotion() && now - this.lastTypeFrame > TYPE_FRAME_MS) {
          this.typeFrame ^= 1;
          this.lastTypeFrame = now;
        }
        break;
      }

      case "stalled": {
        this.alpha = 1;
        if (this.waypoints.length) this.moveStep(now, dt);
        break;
      }

      case "delivering": {
        this.alpha = 1;
        if (this.moveStep(now, dt)) break;
        const qi = this.office.deliveryQueue.indexOf(this.id);
        const slotIdx = qi >= 0 ? Math.min(qi, LAYOUT.queueSlots.length - 1) : 0;
        const slot = LAYOUT.queueSlots[slotIdx];
        if (Math.abs(this.x - slot.x) > 2 || Math.abs(this.y - slot.y) > 2) {
          this.waypoints = [{ x: slot.x, y: slot.y }];
          break;
        }
        if (qi === 0) {
          if (!this.presentUntil) this.presentUntil = now + PRESENT_MS;
          if (now >= this.presentUntil) {
            this.office.deliveryQueue.shift();
            this.presentUntil = 0;
            this.office.deliveredPile = Math.min(this.office.deliveredPile + 1, 8);
            this.office.coordinator.nod(now);
            this.state = "celebrating";
            this.celebrateStart = now;
            this.celebrateUntil = now + CELEBRATE_MS;
            this._spawnCelebrationSparkles(now);
          }
        }
        break;
      }

      case "celebrating": {
        if (now >= this.celebrateUntil) {
          this.celebrateUntil = 0;
          // Free craft stall/pad and allow meadow standby promotion
          this.office.releaseWorkstation(this, true);
          this.restSpot = this.office.claimRestSpot(this.id);
          this.state = "rest_walk";
          this.waypoints = this.pathTo(this.restSpot.x, this.restSpot.y);
        }
        break;
      }

      case "rest_walk": {
        if (!this.moveStep(now, dt)) {
          this.state = "resting";
          this.bubble.mood = "dim";
          if (!this.bubble.text) this.bubble.setText("Completed — relaxing at Waddle Dee Café!");
        }
        break;
      }

      case "resting": {
        this.bobT += dt;
        if (!prefersReducedMotion() && now - this.lastZzz > ZZZ_MS) {
          this.lastZzz = now;
          this.zzz.push({ x: this.x + 18, y: this.y - 52, t: 0 });
          if (this.zzz.length > 3) this.zzz.shift();
        }
        for (const z of this.zzz) z.t += dt;
        this.zzz = this.zzz.filter((z) => z.t <= 1500);
        break;
      }

      case "recalled": {
        if (!this.moveStep(now, dt)) {
          this.state = "working";
        }
        break;
      }

      case "failed": {
        if (this.moveStep(now, dt)) break;
        if (!this.throwAnim && this.bin) {
          this.throwAnim = {
            t0: now,
            from: { x: this.x + 8, y: this.y - 38 },
            to: this.bin,
          };
        }
        if (!this.throwAnim || now - this.throwAnim.t0 > THROW_MS) {
          this.throwAnim = null;
          this.state = "failed_back";
          const home = this.workstationStandPoint();
          this.waypoints = this.pathTo(home.x, home.y);
        }
        break;
      }

      case "failed_back": {
        if (!this.moveStep(now, dt)) {
          this.state = "failed_idle";
        }
        break;
      }

      case "failed_idle": {
        break;
      }
    }
  }

  /* ---------- visual pose, drawing & hit testing -------------------- */
  isWalking() {
    return (
      this.waypoints.length > 0 &&
      ["spawning", "working", "delivering", "rest_walk", "recalled", "failed", "failed_back"].includes(this.state)
    );
  }

  isSeatedAtDesk() {
    return (
      !!this.desk &&
      !this.isWalking() &&
      ["working", "stalled", "failed_idle"].includes(this.state)
    );
  }

  seatPosition() {
    if (this.isSeatedAtDesk()) {
      const stallSprite = getTownSprite(this.desk.style);
      const stallH = stallSprite ? stallSprite.h : 96;
      return {
        x: this.desk.x - 28,
        y: this.desk.y - Math.max(10, Math.round(stallH * 0.14)),
        width: 56,
      };
    }
    if (this.pad && !this.isWalking() && ["working", "stalled", "failed_idle"].includes(this.state)) {
      return {
        x: this.pad.x,
        y: this.pad.y - 10,
        width: 50,
      };
    }
    return {
      x: this.x,
      y: this.y,
      width: this.state === "resting" ? 50 : 54,
    };
  }

  headPos() {
    const pos = this.seatPosition();
    const h = Math.round((pos.width * 128) / 104);
    return { x: pos.x, y: pos.y - h + 14 };
  }

  hitBounds() {
    const pos = this.seatPosition();
    const h = Math.round((pos.width * 128) / 104);
    const pad = 10;
    const w = pos.width + pad * 2;
    return {
      x: pos.x - w / 2,
      y: pos.y - h - pad,
      w,
      h: h + pad * 2,
    };
  }

  hitTest(px, py) {
    if (this.bubble.hitTest(px, py)) return true;
    const b = this.hitBounds();
    return px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h;
  }

  drawSprite(ctx, now, isHighlighted = false) {
    const walking = this.isWalking();
    const pos = this.seatPosition();
    const reduced = prefersReducedMotion();
    let frame = FRAMES.IDLE_FRONT;
    let dy = 0;
    let flip = false;

    if (walking) {
      if (this.state === "delivering" || this.state === "failed") {
        frame = FRAMES.DELIVER_CARRY;
        dy = reduced ? 0 : (this.walkFrame ? -2.5 : 0);
      } else {
        frame = this.walkFrame ? FRAMES.WALK_SIDE_A : FRAMES.WALK_SIDE_B;
        dy = reduced ? 0 : (this.walkFrame ? -1.5 : 0);
      }
      flip = this.facing < 0;
    } else {
      switch (this.state) {
        case "working":
          frame = this.typeFrame ? FRAMES.SIT_WORK_B : FRAMES.SIT_WORK_A;
          dy = reduced ? 0 : Math.sin(this.bobT / 150) * 1.4;
          break;
        case "delivering":
          frame = FRAMES.DELIVER_CARRY;
          break;
        case "celebrating": {
          frame = FRAMES.CELEBRATE_HOP;
          const progress = Math.min(1, Math.max(0, (now - this.celebrateStart) / CELEBRATE_MS));
          dy = reduced ? -3 : -Math.abs(Math.sin(progress * Math.PI * 3)) * 18;
          break;
        }
        case "resting":
          frame = FRAMES.REST_SLEEP;
          dy = reduced ? 0 : Math.sin(this.bobT / 520) * 1.2;
          break;
        case "stalled":
        case "failed_idle":
          frame = FRAMES.FAIL_SLUMP;
          break;
        case "failed":
          frame = FRAMES.DELIVER_CARRY;
          break;
        default:
          frame = FRAMES.IDLE_FRONT;
          break;
      }
    }

    // Highlight halo when selected or hovered
    if (isHighlighted) {
      ctx.save();
      ctx.fillStyle = "rgba(236, 92, 155, 0.24)";
      ctx.strokeStyle = "#EC5C9B";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y - 3, pos.width * 0.48, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    drawCharacterFrame(ctx, this.character.sheetUrl, frame, pos.x, pos.y, {
      width: pos.width,
      dy,
      flip,
      alpha: this.alpha,
      fallbackKey: this.character.id,
    });

    // Draw compact nameplate for meadow star-pad or resting workers (stall workers get stall nameplates)
    if (!this.isSeatedAtDesk() && !walking && ["working", "stalled", "failed_idle", "resting"].includes(this.state)) {
      this._drawMicroTag(ctx, pos.x, pos.y + 4);
    }

    // Pulsing approval badge takes priority over stalled clock badge
    if (this.needsApproval) {
      const h = this.headPos();
      drawApprovalBadge(ctx, h.x + 22, h.y + 4, now);
    } else if (this.state === "stalled") {
      const h = this.headPos();
      drawStalledBadge(ctx, h.x + 22, h.y + 4, now);
    }

    // Celebration star sparkles
    if (this.sparkles.length) {
      for (const sp of this.sparkles) {
        if (now < sp.born) continue;
        const lifeT = (now - sp.born) / sp.life;
        if (lifeT >= 1) continue;
        ctx.save();
        ctx.globalAlpha = 1 - lifeT;
        drawStarShape(ctx, sp.x, sp.y, sp.size, sp.size * 0.45, sp.color);
        ctx.restore();
      }
    }
  }

  _drawMicroTag(ctx, cx, yTop) {
    ctx.save();
    const raw = this.name;
    const label = raw.length > 10 ? raw.slice(0, 9) + "…" : raw;
    ctx.font = "700 10px 'Inter','PingFang SC',sans-serif";
    const tw = Math.min(82, Math.max(38, ctx.measureText(label).width + 16));
    const x = Math.round(cx - tw / 2);
    const y = Math.round(yTop);
    ctx.fillStyle = "rgba(255, 252, 245, 0.95)";
    ctx.strokeStyle = "#BFA282";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, tw, 15, 7);
    ctx.fill();
    ctx.stroke();

    const ledColors = {
      working: "#2BA874",
      stalled: "#D98218",
      failed_idle: "#D63B47",
      resting: "#4A95DC",
    };
    ctx.fillStyle = ledColors[this.state] || "#EC5C9B";
    ctx.beginPath();
    ctx.arc(x + 7, y + 7.5, 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#291D38";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x + 13, y + 8);
    ctx.restore();
  }

  drawBubbleAndFx(ctx, now, allowFullBubble) {
    const walkingToDeliver = ["delivering", "celebrating", "rest_walk", "spawning"].includes(this.state)
      && (this.waypoints.length > 0 || this.state === "celebrating");
    this.bubble.visible = allowFullBubble && !walkingToDeliver;

    const h = this.headPos();
    const cx = Math.max(
      BUBBLE.width / 2 + 8,
      Math.min(LAYOUT.W - BUBBLE.width / 2 - 8, h.x)
    );
    this.bubble.draw(ctx, cx, h.x, h.y, now);

    // Floating ZZZ while resting on picnic blankets
    if (this.state === "resting" && this.zzz.length) {
      ctx.save();
      ctx.font = "800 16px 'Inter', sans-serif";
      for (const z of this.zzz) {
        const t = z.t / 1500;
        if (t >= 1) continue;
        ctx.globalAlpha = 1 - t;
        ctx.fillStyle = "#5B8AD6";
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 3;
        const zx = z.x + t * 14;
        const zy = z.y - t * 28;
        ctx.strokeText("Z", zx, zy);
        ctx.fillText("Z", zx, zy);
      }
      ctx.restore();
    }

    // Crumpled paper toss arc into wooden star barrel on failure
    if (this.throwAnim) {
      const t = Math.min(1, (now - this.throwAnim.t0) / THROW_MS);
      const { from, to } = this.throwAnim;
      const x = from.x + (to.x - from.x) * t;
      const y = from.y + (to.y - 16 - from.y) * t - 48 * Math.sin(Math.PI * t);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(t * 6);
      ctx.fillStyle = "#FFFDF6";
      ctx.strokeStyle = "#8C4256";
      ctx.lineWidth = 1.5;
      ctx.fillRect(-6, -4, 12, 9);
      ctx.strokeRect(-6, -4, 12, 9);
      ctx.restore();
    }
  }
}

/* ====================================== Kirby — Warp Star Pavilion Leader */
export class Coordinator {
  constructor() {
    this.meta = { ...DEFAULT_COORDINATOR };
    this.nodUntil = 0;
    this.bubble = new CoordinatorBubble();
    this.nextCheer = 0;
    this.sparkles = [];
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
    if (now > this.bubble.until && Math.random() < 0.65) {
      this.bubble.cheer(now, 3400);
    }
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

  update(now, dt, anyWorking) {
    if (this.sparkles.length) {
      for (const sp of this.sparkles) {
        sp.y += (sp.vy * dt) / 1000;
      }
      this.sparkles = this.sparkles.filter((sp) => now - sp.born < sp.life);
    }

    if (anyWorking) {
      if (!this.nextCheer) this.nextCheer = now + 7000 + Math.random() * 6000;
      if (now >= this.nextCheer && now > this.bubble.until) {
        this.bubble.cheer(now, 3800);
        this.nextCheer = now + 16000 + Math.random() * 14000;
      }
    } else {
      this.nextCheer = 0;
    }
  }

  draw(ctx, now, deliveredPile) {
    const nodding = now < this.nodUntil;
    const reduced = prefersReducedMotion();
    const idleBob = reduced ? 0 : Math.sin(now / 580) * 1.6;
    const nodDy = nodding && !reduced ? -Math.abs(Math.sin((this.nodUntil - now) / 120)) * 6 : idleBob;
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
      width: 66,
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
  }

  drawBubble(ctx, now) {
    this.bubble.draw(ctx, LAYOUT.boss.headX, LAYOUT.boss.headY, now);
  }
}

/* ============================================ Waddle Dee Town Director */
export class Office {
  constructor() {
    this.workers = new Map();       // id -> Worker
    this.coordinator = new Coordinator();
    this.freeDesks = [...Array(LAYOUT.desks.length).keys()];
    this.usedDesks = new Map();     // id -> deskIdx
    this.freePads = [...Array(LAYOUT.cloudPads.length).keys()];
    this.usedPads = new Map();      // id -> padIdx
    this.restSpotOwners = new Map(); // spotIdx -> id
    this.deliveryQueue = [];
    this.deliveredPile = 0;
    this.deliverablesCount = 0;
    this.collidingAgentIds = new Set();
    this.selectedId = null;
    this.hoveredId = null;
  }

  claimDesk(id) {
    if (this.usedDesks.has(id)) return this.usedDesks.get(id);
    if (!this.freeDesks.length) return -1;
    this.freeDesks.sort((a, b) => a - b);
    const idx = this.freeDesks.shift();
    this.usedDesks.set(id, idx);
    return idx;
  }

  claimPad(id) {
    if (this.usedPads.has(id)) return this.usedPads.get(id);
    if (!this.freePads.length) return -1;
    this.freePads.sort((a, b) => a - b);
    const idx = this.freePads.shift();
    this.usedPads.set(id, idx);
    return idx;
  }

  ensureWorkstation(w) {
    if (w.deskIdx >= 0 || w.padIdx >= 0) return;
    const dIdx = this.claimDesk(w.id);
    if (dIdx >= 0) {
      w.deskIdx = dIdx;
      w.desk = LAYOUT.desks[dIdx];
      return;
    }
    const pIdx = this.claimPad(w.id);
    if (pIdx >= 0) {
      w.padIdx = pIdx;
      w.pad = LAYOUT.cloudPads[pIdx];
    }
  }

  releaseWorkstation(w, promoteStandby = false) {
    let vacatedDeskIdx = -1;
    if (w.deskIdx >= 0) {
      vacatedDeskIdx = w.deskIdx;
      this.usedDesks.delete(w.id);
      if (!this.freeDesks.includes(w.deskIdx)) this.freeDesks.push(w.deskIdx);
      w.deskIdx = -1;
      w.desk = null;
    }
    if (w.padIdx >= 0) {
      this.usedPads.delete(w.id);
      if (!this.freePads.includes(w.padIdx)) this.freePads.push(w.padIdx);
      w.padIdx = -1;
      w.pad = null;
    }
    if (promoteStandby && vacatedDeskIdx >= 0) {
      this.promoteStandbyToDesk();
    }
  }

  promoteStandbyToDesk() {
    if (!this.freeDesks.length) return;
    // Promote earliest active working Star Ally currently on a meadow star pad to an open craft stall
    for (const candidate of this.workers.values()) {
      if (candidate.state === "working" && candidate.deskIdx < 0 && candidate.padIdx >= 0) {
        this.usedPads.delete(candidate.id);
        if (!this.freePads.includes(candidate.padIdx)) this.freePads.push(candidate.padIdx);
        candidate.padIdx = -1;
        candidate.pad = null;

        const newDesk = this.claimDesk(candidate.id);
        if (newDesk >= 0) {
          candidate.deskIdx = newDesk;
          candidate.desk = LAYOUT.desks[newDesk];
          const home = candidate.workstationStandPoint();
          candidate.waypoints = candidate.pathTo(home.x, home.y);
        }
        break;
      }
    }
  }

  claimRestSpot(id) {
    for (const [idx, owner] of this.restSpotOwners) {
      if (owner === id) return { idx, ...LAYOUT.restSpots[idx] };
    }
    for (let i = 0; i < LAYOUT.restSpots.length; i++) {
      if (!this.restSpotOwners.has(i)) {
        this.restSpotOwners.set(i, id);
        return { idx: i, ...LAYOUT.restSpots[i] };
      }
    }
    // Overflow beyond 16 resting Star Allies: tidy offset beside the picnic lawn edge
    const h = hashString(id);
    return {
      idx: -1,
      x: 902 + (h % 5) * 62,
      y: 696 - (Math.floor(h / 5) % 2) * 18,
      kind: "blanket",
    };
  }

  releaseRestSpot(id) {
    for (const [idx, owner] of this.restSpotOwners) {
      if (owner === id) this.restSpotOwners.delete(idx);
    }
  }

  spawn(id, name, character) {
    if (this.workers.has(id)) {
      const existing = this.workers.get(id);
      if (name) existing.name = String(name);
      if (character) existing.updateCharacter(character);
      return existing;
    }
    const deskIdx = this.claimDesk(id);
    const padIdx = deskIdx < 0 ? this.claimPad(id) : -1;
    const w = new Worker(this, id, name, character, deskIdx, padIdx);
    this.workers.set(id, w);
    return w;
  }

  placeRestingImmediately(w) {
    this.releaseWorkstation(w, false);
    const spot = this.claimRestSpot(w.id);
    w.restSpot = spot;
    w.state = "resting";
    w.x = spot.x;
    w.y = spot.y;
    w.waypoints = [];
    w.alpha = 1;
    w.bubble.mood = "dim";
    if (!w.bubble.text) w.bubble.setText("Completed — relaxing at Waddle Dee Café!");
  }

  placeWorkingImmediately(w) {
    this.releaseRestSpot(w.id);
    w.restSpot = null;
    this.ensureWorkstation(w);
    const home = w.workstationStandPoint();
    w.state = "working";
    w.x = home.x;
    w.y = home.y;
    w.waypoints = [];
    w.alpha = 1;
    w.bubble.mood = "normal";
  }

  placeStalledImmediately(w) {
    this.releaseRestSpot(w.id);
    w.restSpot = null;
    this.ensureWorkstation(w);
    const home = w.workstationStandPoint();
    w.state = "stalled";
    w.x = home.x;
    w.y = home.y;
    w.waypoints = [];
    w.alpha = 1;
    w.bubble.mood = "stalled";
  }

  placeFailedImmediately(w) {
    this.releaseRestSpot(w.id);
    w.restSpot = null;
    this.ensureWorkstation(w);
    const home = w.workstationStandPoint();
    w.state = "failed_idle";
    w.x = home.x;
    w.y = home.y;
    w.waypoints = [];
    w.alpha = 1;
    w.bubble.mood = "error";
  }

  get(id) {
    return this.workers.get(id) || null;
  }

  reset() {
    this.workers.clear();
    this.freeDesks = [...Array(LAYOUT.desks.length).keys()];
    this.usedDesks.clear();
    this.freePads = [...Array(LAYOUT.cloudPads.length).keys()];
    this.usedPads.clear();
    this.restSpotOwners.clear();
    this.deliveryQueue.length = 0;
    this.deliveredPile = 0;
    this.deliverablesCount = 0;
    this.collidingAgentIds.clear();
  }

  anyWorking() {
    for (const w of this.workers.values()) {
      if (["spawning", "working", "delivering", "celebrating", "recalled"].includes(w.state)) {
        return true;
      }
    }
    return false;
  }

  update(now, dt) {
    for (const w of this.workers.values()) {
      w.update(now, dt);
    }
    this.coordinator.update(now, dt, this.anyWorking());
  }

  draw(ctx, now) {
    // 1. Kirby's Warp Star Pavilion (upper-right)
    this.coordinator.draw(ctx, now, this.deliveredPile);

    // 2. Depth-sorted entities: craft stalls, tree-stump stools, star barrels, and Star Allies
    const ents = [];

    for (const bin of LAYOUT.trashBins) {
      ents.push({
        y: bin.y,
        draw: () => {
          if (!drawTownSprite(ctx, "star_barrel", bin.x, bin.y)) {
            drawFallbackStarBarrel(ctx, bin.x, bin.y);
          }
        },
      });
    }

    // Draw all 8 alternating berry-pink & mint-leaf Waddle Dee Town Craft Stalls
    for (let i = 0; i < LAYOUT.desks.length; i++) {
      const d = LAYOUT.desks[i];
      let occupant = null;
      for (const [wid, dIdx] of this.usedDesks) {
        if (dIdx === i) {
          occupant = this.workers.get(wid) || null;
          break;
        }
      }

      const stallSprite = getTownSprite(d.style);
      const stallH = stallSprite ? stallSprite.h : 96;
      const seatY = d.y - Math.max(10, Math.round(stallH * 0.14));

      // Craft stall drawn first at d.y
      ents.push({
        y: d.y,
        draw: () => {
          if (!drawTownSprite(ctx, d.style, d.x, d.y)) {
            drawFallbackStall(ctx, d.style, d.x, d.y);
          }
        },
      });

      // Tree-stump stool sits visibly on the left side of the stall right behind the seated character
      ents.push({
        y: d.y + 0.5,
        draw: () => {
          if (!drawTownSprite(ctx, "stump_stool", d.x - 28, seatY + 11)) {
            drawFallbackStumpStool(ctx, d.x - 28, seatY + 11);
          }
        },
      });

      // Stall nameplate drawn cleanly on front-right edge of the stall counter
      if (occupant) {
        ents.push({
          y: d.y + 1.5,
          draw: () => {
            this.drawDeskNameplate(ctx, occupant);
          },
        });
      }
    }

    // Star Allies (craft stall workers sort cleanly at stall.y + 1 so NEVER buried behind awnings/props)
    for (const w of this.workers.values()) {
      const highlighted = w.id === this.selectedId || w.id === this.hoveredId;
      if (w.isSeatedAtDesk()) {
        ents.push({
          y: w.desk.y + 1,
          draw: () => w.drawSprite(ctx, now, highlighted),
        });
      } else {
        ents.push({
          y: w.y,
          draw: () => w.drawSprite(ctx, now, highlighted),
        });
      }
    }

    ents.sort((a, b) => a.y - b.y);
    for (const ent of ents) ent.draw();

    // 3. Speech bubbles on top (prevent bubble piling when crowded: max 3 non-overlapping + focus)
    const workerList = [...this.workers.values()];
    const crowded = workerList.length > 8;
    let allowedBubbleIds = null;
    if (crowded) {
      allowedBubbleIds = new Set();
      const placedCenters = [];
      const canPlace = (w) => {
        const h = w.headPos();
        return placedCenters.every(
          (p) => Math.abs(p.x - h.x) >= 225 || Math.abs(p.y - h.y) >= 92
        );
      };
      const addBubble = (w, force = false) => {
        if (!w || allowedBubbleIds.has(w.id)) return false;
        if (!force && !canPlace(w)) return false;
        allowedBubbleIds.add(w.id);
        placedCenters.push(w.headPos());
        return true;
      };

      if (this.selectedId) addBubble(this.workers.get(this.selectedId), true);
      if (this.hoveredId) addBubble(this.workers.get(this.hoveredId), true);

      const alerts = workerList.filter(
        (w) => w.state === "stalled" || w.state === "failed" || w.state === "failed_idle"
      );
      let alertCount = 0;
      for (const w of alerts) {
        if (alertCount >= 2 || allowedBubbleIds.size >= 3) break;
        if (addBubble(w)) alertCount++;
      }

      const speakers = workerList
        .filter((w) => w.bubble.text && (w.deskIdx >= 0 || w.state === "working"))
        .sort((a, b) => b.lastOutputAt - a.lastOutputAt);
      for (const w of speakers) {
        if (allowedBubbleIds.size >= 3) break;
        addBubble(w);
      }
    }

    // Draw non-focused bubbles first, then focused/hovered bubble on top
    let topWorker = null;
    for (const w of workerList) {
      if (w.id === this.selectedId || w.id === this.hoveredId) {
        topWorker = w;
        continue;
      }
      const allow = !allowedBubbleIds || allowedBubbleIds.has(w.id);
      w.drawBubbleAndFx(ctx, now, allow);
    }
    if (topWorker) {
      topWorker.drawBubbleAndFx(ctx, now, true);
    }

    this.coordinator.drawBubble(ctx, now);

    // Subtle inbox count pill on Kirby's Warp Star Pavilion when deliverables exist
    if (this.deliverablesCount > 0) {
      ctx.save();
      const label = `★ ${this.deliverablesCount}`;
      ctx.font = "800 10.5px 'Inter', sans-serif";
      const pw = Math.max(36, ctx.measureText(label).width + 14);
      const px = Math.round(LAYOUT.boss.x + 76 - pw / 2);
      const py = LAYOUT.boss.pavilionBottom - 122;
      ctx.fillStyle = "#B42265";
      ctx.strokeStyle = "#FFFDF7";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(px, py, pw, 19, 9.5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#FFFFFF";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, px + pw / 2, py + 10);
      ctx.restore();
    }
  }

  drawDeskNameplate(ctx, w) {
    const d = w.desk;
    if (!d) return;
    ctx.save();
    const hasCollision = this.collidingAgentIds.has(w.id);
    const label = w.name.length > 11 ? w.name.slice(0, 10) + "…" : w.name;
    ctx.font = "700 10.5px 'Inter','PingFang SC',sans-serif";
    const tw = Math.min(118, Math.max(54, ctx.measureText(label).width + (hasCollision ? 30 : 20)));
    const x = Math.round(d.x + 18 - tw / 2);
    const y = d.y - 12;

    ctx.fillStyle = hasCollision ? "#FFF3CC" : "#FFFBF4";
    ctx.strokeStyle = hasCollision ? "#D98218" : (d.style === "stall_pink" ? "#C84B84" : "#248C66");
    ctx.lineWidth = hasCollision ? 2.2 : 1.8;
    ctx.beginPath();
    ctx.roundRect(x, y, tw, 17, 8);
    ctx.fill();
    ctx.stroke();

    const colors = {
      working: "#2BA874",
      spawning: "#F5B82E",
      delivering: "#F5B82E",
      celebrating: "#EC5C9B",
      resting: "#4A95DC",
      stalled: "#D98218",
      failed: "#D63B47",
      failed_back: "#D63B47",
      failed_idle: "#D63B47",
      recalled: "#2BA874",
    };
    ctx.fillStyle = colors[w.state] || "#8C78A6";
    ctx.beginPath();
    ctx.arc(x + 8, y + 8.5, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#291D38";
    ctx.textBaseline = "middle";
    ctx.fillText(hasCollision ? `${label} !` : label, x + 15, y + 9);
    ctx.restore();
  }

  hitTestPavilion(px, py) {
    const bx = LAYOUT.boss.x;
    const bottom = LAYOUT.boss.pavilionBottom;
    return px >= bx - 122 && px <= bx + 122 && py >= bottom - 140 && py <= bottom + 8;
  }

  hitTestWorker(px, py) {
    // Check selected/hovered worker first if its bubble is on top
    if (this.selectedId) {
      const sel = this.workers.get(this.selectedId);
      if (sel && sel.hitTest(px, py)) return sel;
    }
    const sorted = [...this.workers.values()].sort((a, b) => {
      const ab = a.hitBounds();
      const bb = b.hitBounds();
      return (bb.y + bb.h) - (ab.y + ab.h);
    });
    for (const w of sorted) {
      if (w.hitTest(px, py)) return w;
    }
    return null;
  }
}
