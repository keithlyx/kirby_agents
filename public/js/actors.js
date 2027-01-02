/* Kirby Agents — Waddle Dee Town Office spatial director (re-exports Worker & Coordinator). */

import { LAYOUT, getTownSprite, drawTownSprite, hashString } from "./sprites.js";
import {
  drawFallbackStall,
  drawFallbackStarBarrel,
  drawFallbackStumpStool,
} from "./town-props.js";
import { Worker } from "./worker.js";
import { Coordinator } from "./coordinator.js";

export { Worker, Coordinator };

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
    this.gateSpotOwners = new Map(); // slotIdx -> id
    this.deliveryQueue = [];
    this.deliveredPile = 0;
    this.deliverablesCount = 0;
    this.unreadDeliverablesCount = 0;
    this.displayMode = "auto";
    this.privacyMode = false;
    this.hideResting = false;
    this.collidingAgentIds = new Set();
    this.selectedId = null;
    this.hoveredId = null;
    this.showSpeechBubbles = false;
  }

  isWorkerVisibleOnStage(w) {
    if (!w) return false;
    if (!this.hideResting) return true;
    return w.state !== "resting" || w.id === this.selectedId;
  }

  getGateWaitingCount() {
    let count = 0;
    for (const w of this.workers.values()) {
      if (w.isWaitingForInput()) count++;
    }
    return count;
  }

  getPavilionCatchUpLabel() {
    const unread = this.unreadDeliverablesCount;
    const total = this.deliverablesCount;
    const gate = this.getGateWaitingCount();
    if (unread > 0 && gate > 0) return `★ ${unread} ready · ${gate} gate`;
    if (unread > 0) return `★ ${unread} ready`;
    if (gate > 0) return `✋ ${gate} at gate`;
    if (total > 0) return `★ ${total} desk`;
    return "";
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

  claimGateSlot(id) {
    for (const [idx, owner] of this.gateSpotOwners) {
      if (owner === id) return { idx, ...LAYOUT.gateSlots[idx] };
    }
    for (let i = 0; i < LAYOUT.gateSlots.length; i++) {
      if (!this.gateSpotOwners.has(i)) {
        this.gateSpotOwners.set(i, id);
        return { idx: i, ...LAYOUT.gateSlots[i] };
      }
    }
    const h = hashString(id);
    return {
      idx: -1,
      x: LAYOUT.gate.x + ((h % 5) - 2) * 44,
      y: LAYOUT.gate.y + 30 + (Math.floor(h / 5) % 2) * 18,
    };
  }

  releaseGateSlot(id) {
    for (const [idx, owner] of this.gateSpotOwners) {
      if (owner === id) this.gateSpotOwners.delete(idx);
    }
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
    // Promote earliest active working Star Ally currently on a meadow/terrace pad to an open craft stall
    for (const candidate of this.workers.values()) {
      if (candidate.state === "working" && candidate.deskIdx < 0 && candidate.padIdx >= 0 && !candidate.gateSpot) {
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
    // Overflow beyond 16 resting Star Allies: tidy offset beside the East picnic lawn edge
    const h = hashString(id);
    return {
      idx: -1,
      x: 1146 + (h % 4) * 110,
      y: 696 - (Math.floor(h / 4) % 2) * 18,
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
    this.releaseGateSlot(w.id);
    w.gateSpot = null;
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

  placeDeliveringImmediately(w, slotOffset = 0) {
    this.releaseGateSlot(w.id);
    w.gateSpot = null;
    this.releaseRestSpot(w.id);
    w.restSpot = null;
    this.ensureWorkstation(w);
    w.state = "delivering";
    if (!this.deliveryQueue.includes(w.id)) {
      this.deliveryQueue.push(w.id);
    }
    const qi = Math.max(0, this.deliveryQueue.indexOf(w.id));
    const slot = LAYOUT.queueSlots[Math.min(qi, LAYOUT.queueSlots.length - 1)];
    if (slotOffset === 0 && qi === 0) {
      w.x = LAYOUT.aisleX;
      w.y = 488;
      w.waypoints = [{ x: slot.x, y: slot.y }];
    } else {
      w.x = slot.x;
      w.y = slot.y;
      w.waypoints = [];
    }
    w.presentUntil = 0;
    w.alpha = 1;
    w.bubble.mood = "normal";
  }

  placeWaitingAtGateImmediately(w) {
    this.releaseRestSpot(w.id);
    w.restSpot = null;
    this.ensureWorkstation(w);
    w.state = "working";
    w.alpha = 1;
    w.bubble.mood = "normal";
    w.syncGatePosition(true);
  }

  placeWorkingImmediately(w) {
    this.releaseGateSlot(w.id);
    w.gateSpot = null;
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
    this.releaseGateSlot(w.id);
    w.gateSpot = null;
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
    this.releaseGateSlot(w.id);
    w.gateSpot = null;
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
    this.gateSpotOwners.clear();
    this.deliveryQueue.length = 0;
    this.deliveredPile = 0;
    this.deliverablesCount = 0;
    this.unreadDeliverablesCount = 0;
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
    this.coordinator.update(now, dt);
  }

  draw(ctx, now) {
    // 1. Kirby's Warp Star Pavilion (top-center of Town Square)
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

    // Draw all 8 alternating berry-pink & mint-leaf Craft Stalls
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

      ents.push({
        y: d.y,
        draw: () => {
          if (!drawTownSprite(ctx, d.style, d.x, d.y)) {
            drawFallbackStall(ctx, d.style, d.x, d.y);
          }
        },
      });

      ents.push({
        y: d.y + 0.5,
        draw: () => {
          if (!drawTownSprite(ctx, "stump_stool", d.x - 28, seatY + 11)) {
            drawFallbackStumpStool(ctx, d.x - 28, seatY + 11);
          }
        },
      });

      // Only draw stall nameplate when occupant is actually seated at their bench
      if (occupant && occupant.isSeatedAtDesk()) {
        ents.push({
          y: d.y + 1.5,
          draw: () => {
            this.drawDeskNameplate(ctx, occupant);
          },
        });
      }
    }

    // Star Allies (craft stall workers sort cleanly at stall.y + 1 so never buried behind awnings)
    for (const w of this.workers.values()) {
      if (!this.isWorkerVisibleOnStage(w)) continue;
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

    // 3. Draw ambient FX (ZZZ, paper toss); keep speech bubbles hidden by default so town stays crisp
    for (const w of this.workers.values()) {
      if (!this.isWorkerVisibleOnStage(w)) continue;
      w.drawBubbleAndFx(ctx, now, this.showSpeechBubbles);
    }

    this.coordinator.drawBubble(ctx, now);

    // Clickable "While You Were Away" catch-up pill on Kirby's Warp Star Pavilion
    const catchUpLabel = this.getPavilionCatchUpLabel();
    if (catchUpLabel) {
      ctx.save();
      const hasUnread = this.unreadDeliverablesCount > 0;
      const hasGate = this.getGateWaitingCount() > 0;
      ctx.font = "800 10.5px 'Inter', sans-serif";
      const pw = Math.max(66, ctx.measureText(catchUpLabel).width + 16);
      // Anchor right edge neatly with Kirby's Pavilion roof so wider catch-up labels never spill out
      const px = Math.round(LAYOUT.boss.x + 116 - pw);
      const py = LAYOUT.boss.pavilionBottom - 126;
      ctx.fillStyle = hasUnread ? "#B42265" : (hasGate ? "#B85A00" : "#FFF4D9");
      ctx.strokeStyle = (hasUnread || hasGate) ? "#FFFDF7" : "#C84B84";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(px, py, pw, 20, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = (hasUnread || hasGate) ? "#FFFFFF" : "#3C244D";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(catchUpLabel, px + pw / 2, py + 10.5);
      ctx.restore();
    }
  }

  drawDeskNameplate(ctx, w) {
    const d = w.desk;
    if (!d) return;
    ctx.save();
    const hasCollision = this.collidingAgentIds.has(w.id);
    const name = w.displayName;
    const label = name.length > 11 ? name.slice(0, 10) + "…" : name;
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
    if (this.selectedId) {
      const sel = this.workers.get(this.selectedId);
      if (sel && this.isWorkerVisibleOnStage(sel) && sel.hitTest(px, py)) return sel;
    }
    const sorted = [...this.workers.values()]
      .filter((w) => this.isWorkerVisibleOnStage(w))
      .sort((a, b) => {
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

