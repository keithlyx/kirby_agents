/* Kirby Agents — window.__officeDebug() snapshot builder and invariant checks. */

import { LAYOUT } from "./sprites.js";

export function buildOfficeDebugSnapshot({ office, camera, roster, appState, getUiState }) {
  const agents = [...office.workers.values()].map((w) => {
    const pos = w.seatPosition();
    const scr = camera.worldToScreen(pos.x, pos.y);
    return {
      id: w.id,
      name: w.name,
      state: w.state,
      activity: w.activity,
      harness: w.harness,
      workMode: w.workMode || "swe",
      parcelKind: w.parcelKind || "code",
      sourceApp: w.sourceApp || "",
      linksCount: Array.isArray(w.links) ? w.links.length : 0,
      project: w.project || "",
      needsApproval: Boolean(w.needsApproval),
      waitingForInput: w.isWaitingForInput(),
      slot: w.character?.slot ?? 0,
      characterId: w.character?.id || "",
      x: Math.round(pos.x),
      y: Math.round(pos.y),
      screenX: Math.round(scr.x),
      screenY: Math.round(scr.y),
      deskIdx: w.deskIdx,
      padIdx: w.padIdx,
      restSpotIdx: w.restSpot ? w.restSpot.idx : -1,
      gateSlotIdx: w.gateSpot ? w.gateSpot.idx : -1,
      atGate: Boolean(w.gateSpot),
      onDesk: w.deskIdx >= 0,
      hasRestSpot: !!w.restSpot,
      tokensTotal: w.tokens?.total || 0,
      visible: w.alpha > 0 && w.x >= 0 && w.x <= LAYOUT.W && w.y >= 0 && w.y <= LAYOUT.H,
    };
  });

  const violations = [];
  const desks = new Set();
  const pads = new Set();
  const rests = new Set();
  const gates = new Set();
  for (const a of agents) {
    if (a.deskIdx >= 0 && a.padIdx >= 0) violations.push(`dual-workstation:${a.id}`);
    if ((a.deskIdx >= 0 || a.padIdx >= 0) && a.hasRestSpot) violations.push(`workstation-and-rest:${a.id}`);
    if (a.deskIdx >= 0) {
      if (desks.has(a.deskIdx)) violations.push(`desk-collision:${a.deskIdx}`);
      desks.add(a.deskIdx);
    }
    if (a.padIdx >= 0) {
      if (pads.has(a.padIdx)) violations.push(`pad-collision:${a.padIdx}`);
      pads.add(a.padIdx);
    }
    if (a.restSpotIdx >= 0) {
      if (rests.has(a.restSpotIdx)) violations.push(`rest-collision:${a.restSpotIdx}`);
      rests.add(a.restSpotIdx);
    }
    if (a.gateSlotIdx >= 0) {
      if (gates.has(a.gateSlotIdx)) violations.push(`gate-collision:${a.gateSlotIdx}`);
      gates.add(a.gateSlotIdx);
    }
  }
  const drawerOpen = Boolean(roster.drawerEl && !roster.drawerEl.classList.contains("hidden"));
  const rosterCount = roster.getVisibleCount();
  if (roster.activeFilter === "all" && !roster.searchQuery && rosterCount !== agents.length) {
    violations.push(`roster-mismatch:${rosterCount}!=${agents.length}`);
  }

  const ui = getUiState();

  return {
    sessionLabel: appState.sessionLabel,
    sessionActive: appState.sessionActive,
    demo: appState.demo,
    redact: appState.redact,
    privacyMode: ui.privacyMode,
    privacyLocked: Boolean(appState.redact),
    focusPacing: ui.focusPacing,
    kioskMode: ui.kioskMode,
    allSessionsMode: appState.sessionId === "__all__",
    displayMode: ui.displayMode,
    layoutMode: ui.layoutMode,
    rosterOpen: ui.rosterOpen,
    camera: camera.snapshot(),
    offscreenAlerts: ui.offscreenAlerts,
    replay: { ...appState.replay },
    agentCount: office.workers.size,
    rosterCount,
    attentionCount: roster.getAttentionCount(),
    gateWaitingCount: office.getGateWaitingCount(),
    needsApprovalCount: agents.filter((a) => a.needsApproval).length,
    deliverablesCount: roster.deliverables.length,
    unreadDeliverablesCount: roster.getUnreadDeliverablesCount(),
    pavilionCatchUpLabel: office.getPavilionCatchUpLabel(),
    collisionCount: roster.collisions.length,
    activeFilter: roster.activeFilter,
    searchQuery: roster.searchQuery,
    drawerOpen,
    inboxOpen: roster.inboxOpen,
    selectedAgentId: roster.selectedAgentId,
    invariants: { ok: violations.length === 0, violations },
    agents,
  };
}
