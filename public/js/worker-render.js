/* Kirby Agents — Star Ally sprite pose renderer, micro-nameplates, and ambient FX. */

import { FRAMES, LAYOUT, drawCharacterFrame, prefersReducedMotion } from "./sprites.js";
import { BUBBLE } from "./bubbles.js";
import {
  drawHeldParcel,
  drawInputGateBadge,
  drawStalledBadge,
  drawStarShape,
  drawWorkCue,
  resolveEffectiveWorkMode,
} from "./town-props.js";
import { drawActorTreatFx, getTreatHopOffset, isTreatHopping } from "./treats.js";

export function drawWorkerMicroTag(ctx, worker, cx, yTop) {
    ctx.save();
    const raw = worker.displayName;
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
      delivering: "#F5B82E",
      celebrating: "#EC5C9B",
      stalled: "#D98218",
      failed_idle: "#D63B47",
      resting: "#4A95DC",
    };
    ctx.fillStyle = worker.isWaitingForInput() ? "#D98218" : (ledColors[worker.state] || "#EC5C9B");
    ctx.beginPath();
    ctx.arc(x + 7, y + 7.5, 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#291D38";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x + 13, y + 8);
    ctx.restore();
}

export function drawWorkerSprite(ctx, worker, now, isHighlighted = false, celebrateMs = 1100) {
    const walking = worker.isWalking();
    const waitingAtGate = !walking && worker.isWaitingForInput();
    const pos = worker.seatPosition();
    const reduced = prefersReducedMotion();
    let frame = FRAMES.IDLE_FRONT;
    let dy = 0;
    let flip = false;

    if (walking) {
      if (worker.state === "delivering" || worker.state === "failed") {
        frame = FRAMES.DELIVER_CARRY;
        dy = reduced ? 0 : (worker.walkFrame ? -2.5 : 0);
      } else {
        frame = worker.walkFrame ? FRAMES.WALK_SIDE_A : FRAMES.WALK_SIDE_B;
        dy = reduced ? 0 : (worker.walkFrame ? -1.5 : 0);
      }
      flip = worker.facing < 0;
    } else if (waitingAtGate) {
      frame = FRAMES.IDLE_FRONT;
      if (!reduced) {
        const hopPhase = (now % 1800) / 1800;
        const hop = hopPhase < 0.28 ? Math.sin((hopPhase / 0.28) * Math.PI) : 0;
        dy = -hop * 4;
        flip = Math.floor(now / 2600) % 2 === 1;
      }
    } else {
      switch (worker.state) {
        case "working":
          frame = worker.typeFrame ? FRAMES.SIT_WORK_B : FRAMES.SIT_WORK_A;
          dy = reduced ? 0 : Math.sin(worker.bobT / 190) * 1.2;
          break;
        case "delivering":
          frame = FRAMES.DELIVER_CARRY;
          dy = reduced ? 0 : Math.sin(now / 240) * 1.4;
          break;
        case "celebrating": {
          frame = FRAMES.CELEBRATE_HOP;
          const progress = Math.min(1, Math.max(0, (now - worker.celebrateStart) / celebrateMs));
          dy = reduced ? -3 : -Math.abs(Math.sin(progress * Math.PI * 3)) * 18;
          break;
        }
        case "resting":
          frame = FRAMES.REST_SLEEP;
          dy = reduced ? 0 : Math.sin(worker.bobT / 520) * 1.2;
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

    if (worker.treatFx) {
      dy += getTreatHopOffset(worker.treatFx, now, reduced);
      if (!walking && worker.state !== "celebrating" && isTreatHopping(worker.treatFx, now)) {
        frame = FRAMES.CELEBRATE_HOP;
      }
    }

    // Subtle trailing golden pixel star glints while carrying a delivery to Kirby
    if (worker.state === "delivering" && !reduced) {
      ctx.save();
      for (let i = 0; i < 3; i++) {
        const age = ((now / 700 + i * 0.33) % 1);
        const sx = pos.x + (i - 1) * 9 + Math.sin(now / 200 + i) * 3;
        const sy = pos.y - 6 + age * 26;
        ctx.globalAlpha = (1 - age) * 0.85;
        drawStarShape(ctx, sx, sy, 3.8, 1.8, i === 1 ? "#FFF6B8" : "#FFD54F");
      }
      ctx.restore();
    }

    // Highlight halo when selected or hovered
    if (isHighlighted) {
      ctx.save();
      ctx.fillStyle = "rgba(236, 92, 155, 0.26)";
      ctx.strokeStyle = "#EC5C9B";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y - 3, pos.width * 0.5, 11.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    drawCharacterFrame(ctx, worker.character.sheetUrl, frame, pos.x, pos.y, {
      width: pos.width,
      dy,
      flip,
      alpha: worker.alpha,
      fallbackKey: worker.character.id,
    });

    // Color-coded held deliverable parcel while carrying output up to Kirby's Desk
    if (worker.state === "delivering") {
      const parcelOffsetX = flip ? -16 : 16;
      drawHeldParcel(ctx, worker.parcelKind, pos.x + parcelOffsetX, pos.y - 34 + dy, now);
    }

    // Small readable activity-aware bench cue right on the counter / pad
    if (!walking && !waitingAtGate && worker.state === "working") {
      const effectiveMode = resolveEffectiveWorkMode(worker.workMode, worker.office?.displayMode || "auto");
      const cueProfile = { workMode: effectiveMode, parcelKind: worker.parcelKind };
      if (worker.isSeatedAtDesk() && worker.desk) {
        drawWorkCue(ctx, worker.activity, worker.desk.x + 12, worker.desk.y - 43, now, cueProfile);
      } else if (worker.pad) {
        drawWorkCue(ctx, worker.activity, worker.pad.x + 28, worker.pad.y - 26, now, cueProfile);
      }
    }

    // Compact nameplate for pad, resting, gate-waiting, and delivering workers
    const showMicroTag =
      (!worker.isSeatedAtDesk() && !walking && ["working", "stalled", "failed_idle", "resting"].includes(worker.state))
      || waitingAtGate
      || worker.state === "delivering";
    if (showMicroTag) {
      drawWorkerMicroTag(ctx, worker, pos.x, pos.y + 4);
    }

    // Golden "?" input badge takes priority over stalled clock badge
    if (worker.isWaitingForInput()) {
      const h = worker.headPos();
      drawInputGateBadge(ctx, h.x, h.y - 12, now);
    } else if (worker.state === "stalled") {
      const h = worker.headPos();
      drawStalledBadge(ctx, h.x + 24, h.y + 4, now);
    }

    // Celebration star sparkles
    if (worker.sparkles.length) {
      for (const sp of worker.sparkles) {
        if (now < sp.born) continue;
        const lifeT = (now - sp.born) / sp.life;
        if (lifeT >= 1) continue;
        ctx.save();
        ctx.globalAlpha = 1 - lifeT;
        drawStarShape(ctx, sp.x, sp.y, sp.size, sp.size * 0.45, sp.color);
        ctx.restore();
      }
    }

    // Client-side Kirby treat toss / floating icon reaction
    if (worker.treatFx) {
      drawActorTreatFx(ctx, worker.treatFx, pos.x, pos.y - 40, now);
    }
}

export function drawWorkerBubbleAndFx(ctx, worker, now, allowFullBubble, throwMs = 650) {
    const walkingToDeliver = ["delivering", "celebrating", "rest_walk", "spawning"].includes(worker.state)
      && (worker.waypoints.length > 0 || worker.state === "celebrating");
    worker.bubble.visible = allowFullBubble && !walkingToDeliver;

    const h = worker.headPos();
    const cx = Math.max(
      BUBBLE.width / 2 + 8,
      Math.min(LAYOUT.W - BUBBLE.width / 2 - 8, h.x)
    );
    worker.bubble.draw(ctx, cx, h.x, h.y, now);

    // Floating ZZZ while resting on picnic blankets
    if (worker.state === "resting" && worker.zzz.length) {
      ctx.save();
      ctx.font = "800 16px 'Inter', sans-serif";
      for (const z of worker.zzz) {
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
    if (worker.throwAnim) {
      const t = Math.min(1, (now - worker.throwAnim.t0) / throwMs);
      const { from, to } = worker.throwAnim;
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
