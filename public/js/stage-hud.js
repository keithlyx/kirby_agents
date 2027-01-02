/* Kirby Agents — canvas pointer/wheel/keyboard interactions, hover tooltip, district switcher, and off-screen alert pills. */

import { LAYOUT } from "./sprites.js";
import { getStatusMeta, resolveEffectiveWorkMode } from "./roster.js";
import { pickRandomTreat } from "./treats.js";

export function createStageHud({ canvas, stageWrapEl, office, camera, roster, getDisplayMode, elements, chimes }) {
  const {
    hoverTipEl,
    hoverTipNameEl,
    hoverTipStatusEl,
    hoverTipDetailEl,
    edgeAlertLeftBtn,
    edgeAlertLeftLabelEl,
    edgeAlertRightBtn,
    edgeAlertRightLabelEl,
    districtNavEl,
    districtBtns,
  } = elements;

  let lastLeftAlerts = [];
  let lastRightAlerts = [];
  let leftCycleIdx = 0;
  let rightCycleIdx = 0;

  function hideHoverTip() {
    if (hoverTipEl) hoverTipEl.classList.add("hidden");
  }

  function showHoverTip(worker, screenX, screenY) {
    if (!hoverTipEl || !worker || !stageWrapEl) return;
    const displayMode = getDisplayMode();
    const effMode = resolveEffectiveWorkMode(worker.workMode, displayMode);
    if (hoverTipNameEl) hoverTipNameEl.textContent = worker.displayName;
    if (hoverTipStatusEl) {
      if (worker.isWaitingForInput()) {
        hoverTipStatusEl.textContent = effMode === "knowledge" ? "✋ Decision" : "✋ Input";
        hoverTipStatusEl.className = "status-pill st-stalled";
      } else {
        const meta = getStatusMeta(worker.state);
        hoverTipStatusEl.textContent = `${meta.icon} ${meta.label}`;
        hoverTipStatusEl.className = `status-pill ${meta.cls}`;
      }
    }
    if (hoverTipDetailEl) {
      hoverTipDetailEl.textContent = worker.shortActivityLabel(displayMode);
    }
    hoverTipEl.classList.remove("hidden");

    const wrapW = camera.viewW;
    const wrapH = camera.viewH;
    const tipW = hoverTipEl.offsetWidth || 168;
    const tipH = hoverTipEl.offsetHeight || 44;
    const left = Math.max(8, Math.min(wrapW - tipW - 8, Math.round(screenX - tipW / 2)));
    const preferredTop = Math.round(screenY - tipH - 58 * camera.scale);
    const top = preferredTop >= 8 ? preferredTop : Math.min(wrapH - tipH - 46, Math.round(screenY + 14));
    hoverTipEl.style.transform = `translate(${left}px, ${top}px)`;
  }

  function updateHudOverlays() {
    const districts = LAYOUT.districts || [];
    const counts = { west: 0, square: 0, east: 0 };
    const alerts = { west: false, square: false, east: false };
    const leftOffscreen = [];
    const rightOffscreen = [];
    const bounds = camera.getVisibleWorldBounds();

    for (const w of office.workers.values()) {
      if (!office.isWorkerVisibleOnStage(w)) continue;
      const pos = w.seatPosition();
      const d = districts.find((item) => pos.x >= item.minX && pos.x < item.maxX) || districts[1];
      if (d) counts[d.id] = (counts[d.id] || 0) + 1;

      const needsAttn =
        w.isWaitingForInput()
        || w.state === "stalled"
        || w.state === "failed"
        || w.state === "failed_back"
        || w.state === "failed_idle";
      if (!needsAttn) continue;
      if (d) alerts[d.id] = true;

      if (!camera.isWorldPointVisible(pos.x, pos.y, 18)) {
        if (pos.x < bounds.left + 18) leftOffscreen.push({ id: w.id, x: pos.x, y: pos.y, name: w.name });
        else if (pos.x > bounds.right - 18) rightOffscreen.push({ id: w.id, x: pos.x, y: pos.y, name: w.name });
      }
    }

    lastLeftAlerts = leftOffscreen;
    lastRightAlerts = rightOffscreen;

    if (edgeAlertLeftBtn && edgeAlertLeftLabelEl) {
      edgeAlertLeftBtn.classList.toggle("hidden", leftOffscreen.length === 0);
      if (leftOffscreen.length > 0) {
        edgeAlertLeftLabelEl.textContent = `${leftOffscreen.length} !`;
        edgeAlertLeftBtn.setAttribute("aria-label", `Jump to ${leftOffscreen.length} off-screen alert(s) to the west`);
      }
    }
    if (edgeAlertRightBtn && edgeAlertRightLabelEl) {
      edgeAlertRightBtn.classList.toggle("hidden", rightOffscreen.length === 0);
      if (rightOffscreen.length > 0) {
        edgeAlertRightLabelEl.textContent = `${rightOffscreen.length} !`;
        edgeAlertRightBtn.setAttribute("aria-label", `Jump to ${rightOffscreen.length} off-screen alert(s) to the east`);
      }
    }

    const canPan = camera.canPanX();
    if (districtNavEl) {
      districtNavEl.classList.toggle("hidden", !canPan);
    }
    const activeDistrict = camera.currentDistrict();
    for (const btn of districtBtns) {
      const id = btn.dataset.district;
      const isAct = id === activeDistrict;
      btn.classList.toggle("active", isAct);
      btn.setAttribute("aria-pressed", String(isAct));
      const countEl = btn.querySelector(`[data-district-count="${id}"]`);
      if (countEl) countEl.textContent = String(counts[id] || 0);
      const pipEl = btn.querySelector(`[data-district-pip="${id}"]`);
      if (pipEl) pipEl.classList.toggle("hidden", !alerts[id]);
    }
  }

  for (const btn of districtBtns) {
    btn.addEventListener("click", () => {
      const id = btn.dataset.district;
      if (id) {
        camera.jumpToDistrict(id, performance.now());
        updateHudOverlays();
      }
    });
  }

  if (edgeAlertLeftBtn) {
    edgeAlertLeftBtn.addEventListener("click", () => {
      if (!lastLeftAlerts.length) return;
      const target = lastLeftAlerts[leftCycleIdx % lastLeftAlerts.length];
      leftCycleIdx++;
      camera.jumpTo(target.x, target.y, performance.now(), 320);
      updateHudOverlays();
    });
  }

  if (edgeAlertRightBtn) {
    edgeAlertRightBtn.addEventListener("click", () => {
      if (!lastRightAlerts.length) return;
      const target = lastRightAlerts[rightCycleIdx % lastRightAlerts.length];
      rightCycleIdx++;
      camera.jumpTo(target.x, target.y, performance.now(), 320);
      updateHudOverlays();
    });
  }

  function pointerScreenPoint(ev) {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return {
      sx: ev.clientX - r.left,
      sy: ev.clientY - r.top,
    };
  }

  let dragState = null;

  canvas.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0) return;
    const sp = pointerScreenPoint(ev);
    if (!sp) return;
    dragState = {
      id: ev.pointerId,
      startX: sp.sx,
      startY: sp.sy,
      lastX: sp.sx,
      lastY: sp.sy,
      dragging: false,
    };
    if (typeof canvas.setPointerCapture === "function") {
      try { canvas.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
    }
  });

  canvas.addEventListener("pointermove", (ev) => {
    const sp = pointerScreenPoint(ev);
    if (!sp) return;

    if (dragState && dragState.id === ev.pointerId) {
      const totalDist = Math.hypot(sp.sx - dragState.startX, sp.sy - dragState.startY);
      const vis = camera.getVisibleWorldSize();
      const pannable = camera.canPanX() || vis.h < LAYOUT.H - 2;
      if (!dragState.dragging && totalDist > 6 && pannable) {
        dragState.dragging = true;
        canvas.classList.add("is-panning");
        hideHoverTip();
      }
      if (dragState.dragging) {
        const dx = sp.sx - dragState.lastX;
        const dy = sp.sy - dragState.lastY;
        camera.panBy(-dx / camera.scale, -dy / camera.scale);
        dragState.lastX = sp.sx;
        dragState.lastY = sp.sy;
        updateHudOverlays();
        return;
      }
    }

    const pt = camera.screenToWorld(sp.sx, sp.sy);
    const hit = office.hitTestWorker(pt.x, pt.y);
    const hitPav = !hit && office.hitTestPavilion(pt.x, pt.y);
    office.hoveredId = hit ? hit.id : null;
    if (hit) {
      canvas.style.cursor = "pointer";
      const pos = hit.seatPosition();
      const tipScr = camera.worldToScreen(pos.x, pos.y);
      showHoverTip(hit, tipScr.x, tipScr.y);
    } else if (hitPav) {
      canvas.style.cursor = "pointer";
      hideHoverTip();
    } else {
      canvas.style.cursor = camera.canPanX() ? "grab" : "default";
      hideHoverTip();
    }
  });

  function finishPointer(ev, allowClick) {
    if (!dragState || dragState.id !== ev.pointerId) return;
    const wasDragging = dragState.dragging;
    dragState = null;
    canvas.classList.remove("is-panning");

    if (allowClick && !wasDragging) {
      const sp = pointerScreenPoint(ev);
      if (!sp) return;
      const pt = camera.screenToWorld(sp.sx, sp.sy);
      const hit = office.hitTestWorker(pt.x, pt.y);
      if (hit) {
        hideHoverTip();
        hit.giveTreat(pickRandomTreat(), performance.now());
        chimes?.play("treat");
        roster.openDrawer(hit.id, { moveFocus: true });
      } else if (office.hitTestPavilion(pt.x, pt.y)) {
        hideHoverTip();
        roster.openInbox({ moveFocus: true });
      } else {
        roster.closeDrawer(false);
        roster.closeInbox(false);
      }
    }
  }

  canvas.addEventListener("pointerup", (ev) => finishPointer(ev, true));
  canvas.addEventListener("pointercancel", (ev) => finishPointer(ev, false));
  canvas.addEventListener("lostpointercapture", (ev) => finishPointer(ev, false));

  canvas.addEventListener("contextmenu", (ev) => {
    const sp = pointerScreenPoint(ev);
    if (!sp) return;
    const pt = camera.screenToWorld(sp.sx, sp.sy);
    const hit = office.hitTestWorker(pt.x, pt.y);
    if (hit) {
      ev.preventDefault();
      hideHoverTip();
      hit.giveTreat(pickRandomTreat(), performance.now());
      chimes?.play("treat");
      return;
    }
    if (office.hitTestPavilion(pt.x, pt.y)) {
      ev.preventDefault();
      hideHoverTip();
      office.coordinator.giveTreat(pickRandomTreat(), performance.now());
      chimes?.play("treat");
    }
  });

  canvas.addEventListener("pointerleave", () => {
    if (!dragState) {
      office.hoveredId = null;
      hideHoverTip();
    }
  });

  canvas.addEventListener("wheel", (ev) => {
    if (!camera.canPanX()) return;
    const delta = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY;
    if (delta !== 0) {
      ev.preventDefault();
      camera.panBy(delta / camera.scale, 0);
      hideHoverTip();
      updateHudOverlays();
    }
  }, { passive: false });

  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
    const active = document.activeElement;
    if (active && active !== document.body && active !== canvas) return;
    if (!camera.canPanX()) return;
    ev.preventDefault();
    const step = ev.key === "ArrowLeft" ? -140 : 140;
    camera.jumpTo(camera.x + step, camera.y, performance.now(), 240);
    updateHudOverlays();
  });

  return {
    updateHudOverlays,
    hideHoverTip,
    getOffscreenCounts: () => ({ left: lastLeftAlerts.length, right: lastRightAlerts.length }),
  };
}
