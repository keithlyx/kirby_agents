/* Kirby Agents — Star Ally worker state machine, pathfinding, telemetry, and hit testing. */

import { LAYOUT, getTownSprite, loadCharacterSheet, prefersReducedMotion, hashString } from "./sprites.js";
import { CloudBubble } from "./bubbles.js";
import {
  APP_DISPLAY_NAMES,
  PARCEL_DISPLAY_NAMES,
  SPARKLE_COLORS,
  nearestCorridor,
  resolveEffectiveWorkMode,
} from "./town-props.js";
import { drawWorkerBubbleAndFx, drawWorkerSprite } from "./worker-render.js";
import { privateWorkerName } from "./ui-format.js";
import { createTreatReaction } from "./treats.js";

const WALK_SPEED = 155;          // px/s
const DELIVER_WALK_SPEED = 98;   // gentle readable delivery stroll to Kirby
const WALK_FRAME_MS = 165;       // walk step flip
const TYPE_FRAME_MS = 340;       // calm work pose toggle
const PRESENT_MS = 1150;         // presenting star scroll to Kirby
const CELEBRATE_MS = 1100;       // 1.1s joyful celebrate_hop
const THROW_MS = 650;            // crumpled paper arc duration
const ZZZ_MS = 950;              // floating Z spawn interval
const MAX_HISTORY_ENTRIES = 200;
const MAX_HISTORY_CHARS = 2400;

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
    this.gateSpot = null;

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
    this.model = null;
    this.workMode = "swe";
    this.parcelKind = "code";
    this.sourceApp = "";
    this.links = [];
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
    this.treatFx = null;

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
    const speed = this.state === "delivering" ? DELIVER_WALK_SPEED : WALK_SPEED;
    const step = (speed * dt) / 1000;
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

  isWaitingForInput() {
    if (this.needsApproval && ["spawning", "working", "recalled", "stalled"].includes(this.state)) {
      return true;
    }
    return this.activity === "waiting" && ["spawning", "working", "recalled"].includes(this.state);
  }

  syncGatePosition(immediate = false) {
    if (this.isWaitingForInput()) {
      if (!this.gateSpot) {
        this.gateSpot = this.office.claimGateSlot(this.id);
      }
      if (immediate) {
        this.x = this.gateSpot.x;
        this.y = this.gateSpot.y;
        this.waypoints = [];
        this.facing = 1;
      } else {
        const lastWp = this.waypoints.at(-1);
        const alreadyHeading = lastWp && Math.hypot(lastWp.x - this.gateSpot.x, lastWp.y - this.gateSpot.y) < 3;
        const alreadyThere = Math.hypot(this.x - this.gateSpot.x, this.y - this.gateSpot.y) < 3 && this.waypoints.length === 0;
        if (!alreadyHeading && !alreadyThere) {
          this.waypoints = this.pathTo(this.gateSpot.x, this.gateSpot.y);
        }
      }
      return;
    }
    if (this.gateSpot) {
      this.office.releaseGateSlot(this.id);
      this.gateSpot = null;
      if (this.state === "working") {
        const home = this.workstationStandPoint();
        this.waypoints = this.pathTo(home.x, home.y);
      }
    }
  }

  get displayName() {
    return this.office?.privacyMode ? privateWorkerName(this.character) : this.name;
  }

  shortActivityLabel(displayMode = this.office?.displayMode || "auto") {
    const effectiveMode = resolveEffectiveWorkMode(this.workMode, displayMode);
    const appLabel = APP_DISPLAY_NAMES[this.sourceApp] || "";
    const parcelLabel = PARCEL_DISPLAY_NAMES[this.parcelKind] || "Output";
    const isPrivate = Boolean(this.office?.privacyMode);

    if (this.isWaitingForInput()) {
      if (isPrivate) {
        return effectiveMode === "knowledge"
          ? "Waiting for your decision at Star Gate"
          : "Waiting for your input at Star Gate";
      }
      if (effectiveMode === "knowledge") {
        return this.approvalPrompt ? `Needs your call · ${this.approvalPrompt}` : "Waiting for your decision at Star Gate";
      }
      return this.approvalPrompt ? `Needs input · ${this.approvalPrompt}` : "Waiting for your input at Star Gate";
    }
    if (this.state === "delivering") {
      return effectiveMode === "knowledge"
        ? `Delivering ${parcelLabel} to Kirby`
        : "Carrying delivery to Kirby";
    }
    if (this.state === "celebrating") {
      return effectiveMode === "knowledge" ? "Ready at Kirby's Desk!" : "Delivered to Kirby!";
    }
    if (this.state === "resting" || this.state === "rest_walk") return "Resting at Waddle Dee Café";
    if (this.state === "stalled") {
      return effectiveMode === "knowledge" ? "Paused — waiting for update" : "Stalled — waiting for output";
    }
    if (this.state === "failed" || this.state === "failed_back" || this.state === "failed_idle") {
      if (isPrivate) return "Needs attention";
      return this.lastError ? `Needs attention · ${this.lastError}` : "Task failed";
    }

    if (effectiveMode === "knowledge") {
      if (this.activity === "reading") {
        return appLabel ? `Researching · ${appLabel}` : "Researching";
      }
      if (this.activity === "editing") {
        if (this.parcelKind === "deck") return "Designing · Slides";
        if (this.parcelKind === "mail") return "Drafting · Mail";
        return appLabel ? `Drafting · ${appLabel}` : "Drafting";
      }
      if (this.activity === "running") {
        if (this.parcelKind === "sheet") return "Analyzing · Sheets";
        return appLabel ? `Reviewing · ${appLabel}` : "Analyzing";
      }
      return appLabel ? `Working · ${appLabel}` : "Working";
    }

    if (isPrivate) {
      if (this.activity === "editing") return "Editing files";
      if (this.activity === "reading") return "Reading codebase";
      if (this.activity === "running") return "Running check";
      return "Working";
    }

    const lastFile = this.filesTouched.at(-1) || "";
    const shortFile = lastFile ? lastFile.split("/").pop() : "";
    if (this.activity === "editing") {
      return shortFile ? `Editing ${shortFile}` : (this.lastTool ? `Editing · ${this.lastTool}` : "Editing files");
    }
    if (this.activity === "reading") {
      return shortFile ? `Reading ${shortFile}` : (this.lastTool ? `Reading · ${this.lastTool}` : "Reading codebase");
    }
    if (this.activity === "running") {
      return this.lastTool ? `Running ${this.lastTool}` : "Running command";
    }
    return "Working";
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

  appendProgress(text, now = performance.now(), { historyOnly = false } = {}) {
    const clean = String(text || "").replace(/\r/g, "").trim().slice(0, MAX_HISTORY_CHARS);
    if (!clean) return false;
    this.history.push(clean);
    if (this.history.length > MAX_HISTORY_ENTRIES) {
      this.history.splice(0, this.history.length - MAX_HISTORY_ENTRIES);
    }
    if (!historyOnly) this.lastOutputAt = now;
    return true;
  }

  applyTelemetry(data) {
    if (!data || typeof data !== "object") return;
    if (data.activity) this.activity = String(data.activity);
    if (data.harness) this.harness = String(data.harness);
    if (data.model !== undefined) this.model = typeof data.model === "string" ? data.model : null;
    if (data.workMode === "knowledge" || data.workMode === "swe") this.workMode = data.workMode;
    if (typeof data.parcelKind === "string" && data.parcelKind) this.parcelKind = data.parcelKind;
    if (data.sourceApp !== undefined) this.sourceApp = String(data.sourceApp || "");
    if (Array.isArray(data.links)) {
      this.links = data.links
        .filter((l) => l && typeof l.url === "string" && /^https?:\/\//i.test(l.url))
        .map((l) => ({ url: l.url, label: String(l.label || "Open link"), kind: String(l.kind || this.parcelKind || "research") }));
    }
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
    if (this.state === "working" || this.state === "stalled") {
      this.syncGatePosition(false);
    }
  }

  recoverIfStalled() {
    if (this.state === "stalled") {
      this.state = "working";
      this.bubble.mood = "normal";
      this.syncGatePosition(false);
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
    this.office.releaseGateSlot(this.id);
    this.gateSpot = null;
    this.bubble.mood = "normal";
    this.state = "delivering";
    this.presentUntil = 0;
    if (!this.office.deliveryQueue.includes(this.id)) {
      this.office.deliveryQueue.push(this.id);
    }
    const qi = this.office.deliveryQueue.indexOf(this.id);
    const slot = LAYOUT.queueSlots[Math.min(Math.max(0, qi), LAYOUT.queueSlots.length - 1)];
    this.waypoints = this.pathTo(slot.x, slot.y);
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
    if (this.isWaitingForInput()) {
      this.syncGatePosition(false);
    } else {
      this.office.releaseGateSlot(this.id);
      this.gateSpot = null;
      const home = this.workstationStandPoint();
      this.waypoints = this.pathTo(home.x, home.y);
    }
  }

  onFailed(now) {
    if (this.state === "failed" || this.state === "failed_back" || this.state === "failed_idle") return;
    const qi = this.office.deliveryQueue.indexOf(this.id);
    if (qi >= 0) this.office.deliveryQueue.splice(qi, 1);
    this.presentUntil = 0;
    this.celebrateUntil = 0;
    this.throwAnim = null;
    this.office.releaseGateSlot(this.id);
    this.gateSpot = null;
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

  giveTreat(kind = "coffee", now = performance.now()) {
    this.treatFx = createTreatReaction(kind, now);
    const head = this.headPos();
    const count = prefersReducedMotion() ? 2 : 5;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.3;
      const speed = 18 + Math.random() * 20;
      this.sparkles.push({
        x: head.x + (Math.random() - 0.5) * 14,
        y: head.y - 6,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 26,
        size: 3.5 + Math.random() * 2,
        color: SPARKLE_COLORS[i % SPARKLE_COLORS.length],
        born: now + Math.random() * 90,
        life: 580 + Math.random() * 240,
      });
    }
  }

  /* ---------- per-frame update -------------------------------------- */
  update(now, dt) {
    this.bubble.update(now);

    if (this.treatFx && now - this.treatFx.startMs >= this.treatFx.durationMs) {
      this.treatFx = null;
    }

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
          this.syncGatePosition(false);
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
        if (this.isWaitingForInput()) this.bobT += dt;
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
          this.syncGatePosition(false);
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
      ["spawning", "working", "stalled", "delivering", "rest_walk", "recalled", "failed", "failed_back"].includes(this.state)
    );
  }

  isSeatedAtDesk() {
    return (
      !!this.desk &&
      !this.gateSpot &&
      !this.isWaitingForInput() &&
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
        width: 60,
      };
    }
    if (this.pad && !this.gateSpot && !this.isWaitingForInput() && !this.isWalking() && ["working", "stalled", "failed_idle"].includes(this.state)) {
      return {
        x: this.pad.x,
        y: this.pad.y - 10,
        width: 54,
      };
    }
    return {
      x: this.x,
      y: this.y,
      width: this.state === "resting" ? 54 : 60,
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
    if (this.isSeatedAtDesk() && this.desk) {
      const stallW = 142;
      const stallH = 96;
      const left = Math.min(pos.x - pos.width / 2 - pad, this.desk.x - stallW / 2);
      const right = Math.max(pos.x + pos.width / 2 + pad, this.desk.x + stallW / 2);
      const top = Math.min(pos.y - h - pad, this.desk.y - stallH);
      const bottom = Math.max(pos.y + pad, this.desk.y + 8);
      return { x: left, y: top, w: right - left, h: bottom - top };
    }
    const w = pos.width + pad * 2;
    return {
      x: pos.x - w / 2,
      y: pos.y - h - pad,
      w,
      h: h + pad * 2,
    };
  }

  hitTest(px, py) {
    if (this.bubble.visible && this.bubble.hitTest(px, py)) return true;
    const b = this.hitBounds();
    return px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h;
  }

  drawSprite(ctx, now, isHighlighted = false) {
    drawWorkerSprite(ctx, this, now, isHighlighted, CELEBRATE_MS);
  }

  drawBubbleAndFx(ctx, now, allowFullBubble) {
    drawWorkerBubbleAndFx(ctx, this, now, allowFullBubble, THROW_MS);
  }
}
