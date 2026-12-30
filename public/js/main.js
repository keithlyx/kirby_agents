/* Kirby Agents — application boot, SSE client & reconnect manager,
   REST API integration (/api/state, /api/sessions, /api/sessions/select, /api/replay),
   Waddle Dee Town canvas interaction, render loop, and window.__officeDebug() hook. */

import { LAYOUT, loadTownSprites } from "./sprites.js";
import { Scene } from "./scene.js";
import { Office } from "./actors.js";
import { RosterController } from "./roster.js";

const SSE_EVENT_TYPES = [
  "snapshot",
  "spawn",
  "task",
  "progress",
  "output",
  "telemetry",
  "deliverable",
  "state",
  "session",
  "reset",
];

function createChimePlayer() {
  let enabled = false;
  let audioCtx = null;
  try {
    enabled = window.localStorage.getItem("kirbyAgents.soundEnabled") === "true";
  } catch {
    enabled = false;
  }

  function ensureCtx() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctor();
    }
    return audioCtx;
  }

  function play(kind) {
    if (!enabled) return;
    try {
      const ctx = ensureCtx();
      if (!ctx) return;
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (kind === "complete") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(587.33, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.12);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.start(now);
        osc.stop(now + 0.25);
      } else {
        osc.type = "sine";
        osc.frequency.setValueAtTime(280, now);
        osc.frequency.exponentialRampToValueAtTime(196, now + 0.18);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
        osc.start(now);
        osc.stop(now + 0.27);
      }
    } catch {
      /* audio blocked or unsupported */
    }
  }

  return {
    isEnabled: () => enabled,
    toggle() {
      enabled = !enabled;
      try {
        window.localStorage.setItem("kirbyAgents.soundEnabled", String(enabled));
      } catch {
        /* ignore */
      }
      if (enabled) play("complete");
      return enabled;
    },
    play,
  };
}

function boot() {
  const canvas = document.getElementById("office-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  const connPill = document.getElementById("conn-pill");
  const sessionLabelEl = document.getElementById("session-label");
  const agentCountEl = document.getElementById("agent-count");
  const coordinatorChipEl = document.getElementById("coordinator-chip");
  const sessionSelectEl = document.getElementById("session-select");
  const replayControlsEl = document.getElementById("replay-controls");
  const replayToggleBtn = document.getElementById("replay-toggle");
  const replaySpeedSelect = document.getElementById("replay-speed");
  const soundToggleBtn = document.getElementById("sound-toggle");
  const soundLabelEl = document.getElementById("sound-label");
  const notifyToggleBtn = document.getElementById("notify-toggle");
  const notifyLabelEl = document.getElementById("notify-label");
  const redactPillEl = document.getElementById("redact-pill");
  const layoutToggleBtn = document.getElementById("layout-toggle");
  const layoutLabelEl = document.getElementById("layout-label");
  const workspaceEl = document.getElementById("workspace");
  const splitResizerEl = document.getElementById("split-resizer");
  const toastRegionEl = document.getElementById("toast-region");
  const idleHintEl = document.getElementById("idle-hint");
  const offlineHintEl = document.getElementById("offline-hint");
  const reloadBtn = document.getElementById("reload-btn");

  const office = new Office();
  const scene = new Scene();
  const roster = new RosterController(office);
  const chimes = createChimePlayer();

  // URL parameter overrides (?kiosk=1, ?layout=auto|stage|grid)
  const urlParams = new URLSearchParams(window.location.search);
  const kioskParam = urlParams.get("kiosk");
  const kioskMode = urlParams.has("kiosk") && kioskParam !== "0" && kioskParam !== "false";
  if (kioskMode) {
    document.body.classList.add("kiosk-mode");
  }

  // Dynamic responsive layout mode (auto split -> focus stage -> compact grid)
  const LAYOUT_MODES = ["auto", "stage", "grid"];
  const LAYOUT_LABELS = { auto: "Auto", stage: "Stage", grid: "Grid" };
  let layoutMode = "auto";
  try {
    const saved = window.localStorage.getItem("kirbyAgents.layoutMode");
    if (LAYOUT_MODES.includes(saved)) layoutMode = saved;
  } catch {
    layoutMode = "auto";
  }
  const urlLayout = urlParams.get("layout");
  if (LAYOUT_MODES.includes(urlLayout)) {
    layoutMode = urlLayout;
  }

  function applyLayoutMode(nextMode) {
    layoutMode = LAYOUT_MODES.includes(nextMode) ? nextMode : "auto";
    if (workspaceEl) workspaceEl.dataset.layout = layoutMode;
    if (layoutLabelEl) layoutLabelEl.textContent = LAYOUT_LABELS[layoutMode];
    try {
      window.localStorage.setItem("kirbyAgents.layoutMode", layoutMode);
    } catch {
      /* ignore */
    }
  }
  applyLayoutMode(layoutMode);

  if (layoutToggleBtn) {
    layoutToggleBtn.addEventListener("click", () => {
      const next = LAYOUT_MODES[(LAYOUT_MODES.indexOf(layoutMode) + 1) % LAYOUT_MODES.length];
      applyLayoutMode(next);
    });
  }

  // Draggable & keyboard-accessible split-pane resizer (desktop/auto split mode)
  function applyRosterWidth(px) {
    const clamped = Math.round(Math.max(250, Math.min(window.innerWidth * 0.56, px)));
    document.documentElement.style.setProperty("--roster-width", `${clamped}px`);
    return clamped;
  }

  try {
    const savedW = Number(window.localStorage.getItem("kirbyAgents.rosterWidth"));
    if (Number.isFinite(savedW) && savedW >= 250) {
      applyRosterWidth(savedW);
    }
  } catch {
    /* ignore */
  }

  if (splitResizerEl) {
    let dragging = false;
    splitResizerEl.addEventListener("pointerdown", (ev) => {
      dragging = true;
      splitResizerEl.classList.add("dragging");
      document.body.classList.add("is-resizing");
      if (typeof splitResizerEl.setPointerCapture === "function") {
        splitResizerEl.setPointerCapture(ev.pointerId);
      }
    });
    splitResizerEl.addEventListener("pointermove", (ev) => {
      if (!dragging) return;
      applyRosterWidth(window.innerWidth - ev.clientX);
    });
    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      splitResizerEl.classList.remove("dragging");
      document.body.classList.remove("is-resizing");
      try {
        const raw = getComputedStyle(document.documentElement).getPropertyValue("--roster-width");
        const num = parseInt(raw, 10);
        if (Number.isFinite(num) && num >= 250) {
          window.localStorage.setItem("kirbyAgents.rosterWidth", String(num));
        }
      } catch {
        /* ignore */
      }
    };
    splitResizerEl.addEventListener("pointerup", endDrag);
    splitResizerEl.addEventListener("pointercancel", endDrag);
    splitResizerEl.addEventListener("dblclick", () => {
      document.documentElement.style.removeProperty("--roster-width");
      try {
        window.localStorage.removeItem("kirbyAgents.rosterWidth");
      } catch {
        /* ignore */
      }
    });
    splitResizerEl.addEventListener("keydown", (ev) => {
      if (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
      ev.preventDefault();
      const cur = document.getElementById("roster-panel")?.getBoundingClientRect().width || 360;
      const next = applyRosterWidth(cur + (ev.key === "ArrowLeft" ? 28 : -28));
      try {
        window.localStorage.setItem("kirbyAgents.rosterWidth", String(next));
      } catch {
        /* ignore */
      }
    });
  }

  function syncSoundButton() {
    if (!soundToggleBtn) return;
    const on = chimes.isEnabled();
    soundToggleBtn.setAttribute("aria-pressed", String(on));
    if (soundLabelEl) soundLabelEl.textContent = on ? "Sound" : "Muted";
  }
  syncSoundButton();
  if (soundToggleBtn) {
    soundToggleBtn.addEventListener("click", () => {
      chimes.toggle();
      syncSoundButton();
    });
  }

  // Browser desktop Notification API toggle
  let notifyEnabled = false;
  try {
    notifyEnabled = window.localStorage.getItem("kirbyAgents.notifyEnabled") === "true";
  } catch {
    notifyEnabled = false;
  }
  function syncNotifyButton() {
    if (!notifyToggleBtn) return;
    notifyToggleBtn.setAttribute("aria-pressed", String(notifyEnabled));
    if (notifyLabelEl) notifyLabelEl.textContent = notifyEnabled ? "Alerts On" : "Alerts Off";
  }
  function sendDesktopNotification(title, body, tag = "kirby-agents") {
    if (!notifyEnabled || appState.demo) return;
    if (typeof window.Notification !== "function") return;
    if (window.Notification.permission !== "granted") return;
    try {
      new window.Notification(title, { body, tag });
    } catch {
      /* ignore blocked notification */
    }
  }
  syncNotifyButton();
  if (notifyToggleBtn) {
    notifyToggleBtn.addEventListener("click", () => {
      if (notifyEnabled) {
        notifyEnabled = false;
        try { window.localStorage.setItem("kirbyAgents.notifyEnabled", "false"); } catch { /* ignore */ }
        syncNotifyButton();
        return;
      }
      if (typeof window.Notification === "function" && window.Notification.permission === "default") {
        window.Notification.requestPermission().then((perm) => {
          notifyEnabled = perm === "granted";
          try { window.localStorage.setItem("kirbyAgents.notifyEnabled", String(notifyEnabled)); } catch { /* ignore */ }
          syncNotifyButton();
        }).catch(() => {});
      } else {
        notifyEnabled = typeof window.Notification === "function" && window.Notification.permission === "granted";
        try { window.localStorage.setItem("kirbyAgents.notifyEnabled", String(notifyEnabled)); } catch { /* ignore */ }
        syncNotifyButton();
      }
    });
  }

  function showToast(kind, message, agentId = null) {
    if (!toastRegionEl || !message) return;
    while (toastRegionEl.children.length >= 2) {
      toastRegionEl.firstElementChild.remove();
    }
    const toast = document.createElement("div");
    toast.className = `stage-toast toast-${kind}`;
    const span = document.createElement("span");
    span.textContent = message;
    toast.appendChild(span);
    if (agentId) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "toast-action";
      btn.textContent = "Inspect";
      btn.addEventListener("click", () => {
        roster.openDrawer(agentId, { moveFocus: true });
        toast.remove();
      });
      toast.appendChild(btn);
    }
    toastRegionEl.appendChild(toast);
    window.setTimeout(() => {
      if (toast.isConnected) toast.remove();
    }, 4500);
  }

  const appState = {
    sessionId: null,
    sessionActive: false,
    sessionLabel: "",
    demo: false,
    redact: false,
    replay: { active: false, paused: false, speed: 1 },
    sessions: [],
    gotSnapshot: false,
  };

  /* -------------------------------------------------- Debug Inspection Hook */
  window.__officeDebug = () => {
    const agents = [...office.workers.values()].map((w) => ({
      id: w.id,
      name: w.name,
      state: w.state,
      activity: w.activity,
      harness: w.harness,
      project: w.project || "",
      needsApproval: Boolean(w.needsApproval),
      slot: w.character?.slot ?? 0,
      characterId: w.character?.id || "",
      x: Math.round(w.x),
      y: Math.round(w.y),
      deskIdx: w.deskIdx,
      padIdx: w.padIdx,
      restSpotIdx: w.restSpot ? w.restSpot.idx : -1,
      onDesk: w.deskIdx >= 0,
      hasRestSpot: !!w.restSpot,
      tokensTotal: w.tokens?.total || 0,
      visible: w.alpha > 0 && w.x >= 0 && w.x <= LAYOUT.W && w.y >= 0 && w.y <= LAYOUT.H,
    }));

    const violations = [];
    const desks = new Set();
    const pads = new Set();
    const rests = new Set();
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
    }
    const drawerOpen = Boolean(roster.drawerEl && !roster.drawerEl.classList.contains("hidden"));
    const rosterCount = roster.getVisibleCount();
    if (roster.activeFilter === "all" && !roster.searchQuery && rosterCount !== agents.length) {
      violations.push(`roster-mismatch:${rosterCount}!=${agents.length}`);
    }

    return {
      sessionLabel: appState.sessionLabel,
      sessionActive: appState.sessionActive,
      demo: appState.demo,
      redact: appState.redact,
      kioskMode,
      allSessionsMode: appState.sessionId === "__all__",
      layoutMode,
      replay: { ...appState.replay },
      agentCount: office.workers.size,
      rosterCount,
      attentionCount: roster.getAttentionCount(),
      needsApprovalCount: agents.filter((a) => a.needsApproval).length,
      deliverablesCount: roster.deliverables.length,
      collisionCount: roster.collisions.length,
      activeFilter: roster.activeFilter,
      searchQuery: roster.searchQuery,
      drawerOpen,
      inboxOpen: roster.inboxOpen,
      selectedAgentId: roster.selectedAgentId,
      invariants: { ok: violations.length === 0, violations },
      agents,
    };
  };
  window.__kirbyDebug = window.__officeDebug;

  /* ------------------------------------------------------------- UI Helpers */
  function setConn(cls, text) {
    if (!connPill) return;
    connPill.className = "pill " + cls;
    connPill.textContent = text;
  }

  function updateReplayControls(replay) {
    if (replay && typeof replay === "object") {
      appState.replay = {
        active: !!replay.active,
        paused: !!replay.paused,
        speed: Number(replay.speed) || 1,
      };
    } else if (replay === null) {
      appState.replay = { active: false, paused: false, speed: 1 };
    }
    if (!replayControlsEl) return;
    replayControlsEl.classList.toggle("hidden", !appState.replay.active);
    if (replayToggleBtn) {
      replayToggleBtn.textContent = appState.replay.paused ? "Resume" : "Pause";
      replayToggleBtn.setAttribute("aria-pressed", String(appState.replay.paused));
    }
    if (replaySpeedSelect) {
      const targetVal = String(appState.replay.speed);
      if (![...replaySpeedSelect.options].some((o) => o.value === targetVal)) {
        const opt = document.createElement("option");
        opt.value = targetVal;
        opt.textContent = `${targetVal}x`;
        replaySpeedSelect.appendChild(opt);
      }
      replaySpeedSelect.value = targetVal;
    }
  }

  function refreshChrome(meta = null) {
    if (meta && typeof meta === "object") {
      if (meta.sessionId !== undefined) appState.sessionId = meta.sessionId;
      if (meta.sessionActive !== undefined) appState.sessionActive = !!meta.sessionActive;
      if (meta.sessionLabel !== undefined) appState.sessionLabel = String(meta.sessionLabel || "");
      if (meta.demo !== undefined) appState.demo = !!meta.demo;
      if (meta.redact !== undefined) appState.redact = !!meta.redact;
      if (meta.coordinator) {
        office.coordinator.setMeta(meta.coordinator);
      }
      if ("replay" in meta) {
        updateReplayControls(meta.replay);
      }
    }
    if (redactPillEl) {
      redactPillEl.classList.toggle("hidden", !appState.redact);
    }

    const n = office.workers.size;
    if (agentCountEl) {
      agentCountEl.textContent = n === 1 ? "1 agent" : `${n} agents`;
    }
    if (sessionLabelEl) {
      const lbl = appState.sessionLabel || (appState.demo ? "Kirby Agents Demo" : "Waiting for session");
      sessionLabelEl.textContent = lbl;
      sessionLabelEl.title = lbl;
    }
    if (coordinatorChipEl) {
      coordinatorChipEl.textContent = `Coordinator: ${office.coordinator.meta.displayName}`;
    }
    if (meta) {
      if (appState.replay.active) {
        setConn("pill-ok", appState.replay.paused ? "Replay Paused" : `Replay ${appState.replay.speed}x`);
      } else if (appState.demo) {
        setConn("pill-ok", "Demo Mode");
      } else if (appState.sessionActive) {
        setConn("pill-ok", "Live");
      } else {
        setConn("pill-warn", "Standby");
      }
    }
    if (idleHintEl) {
      idleHintEl.classList.toggle("hidden", n > 0 || !appState.gotSnapshot);
    }
  }

  /* --------------------------------------------------- Sessions & Replay API */
  async function fetchSessions() {
    if (!sessionSelectEl) return;
    try {
      const res = await fetch("/api/sessions", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const list = Array.isArray(data.sessions) ? data.sessions : [];
      const currentId = data.currentSessionId || appState.sessionId || "";
      appState.sessions = list;

      sessionSelectEl.replaceChildren();
      if (list.length === 0) {
        const opt = document.createElement("option");
        opt.value = "";
        opt.textContent = appState.demo ? "Synthetic Demo" : (appState.sessionLabel || "No sessions");
        sessionSelectEl.appendChild(opt);
        sessionSelectEl.disabled = true;
        return;
      }

      for (const s of list) {
        const opt = document.createElement("option");
        opt.value = s.id;
        const prefix = s.active ? "● " : "";
        opt.textContent = `${prefix}${s.label || s.id}`;
        if (s.id === currentId) opt.selected = true;
        sessionSelectEl.appendChild(opt);
      }
      sessionSelectEl.disabled = list.length <= 1;
    } catch {
      // Non-fatal: bridge may still be connecting
    }
  }

  async function selectSession(sessionId) {
    if (!sessionId) return;
    try {
      await fetch("/api/sessions/select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId }),
      });
      await fetchInitialState();
      await fetchSessions();
    } catch {
      // Ignore network hiccup; SSE will resync
    }
  }

  async function sendReplayControl(payload) {
    try {
      const res = await fetch("/api/replay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        const nextReplay = data && (data.replay || data.status);
        if (nextReplay) {
          updateReplayControls(nextReplay);
          refreshChrome({ replay: nextReplay });
        }
      }
    } catch {
      // Ignore network hiccup
    }
  }

  if (sessionSelectEl) {
    sessionSelectEl.addEventListener("change", () => {
      selectSession(sessionSelectEl.value);
    });
  }

  if (replayToggleBtn) {
    replayToggleBtn.addEventListener("click", () => {
      const action = appState.replay.paused ? "resume" : "pause";
      appState.replay.paused = !appState.replay.paused;
      updateReplayControls(appState.replay);
      refreshChrome({ replay: appState.replay });
      sendReplayControl({ action, speed: appState.replay.speed });
    });
  }

  if (replaySpeedSelect) {
    replaySpeedSelect.addEventListener("change", () => {
      const speed = Number(replaySpeedSelect.value) || 1;
      appState.replay.speed = speed;
      updateReplayControls(appState.replay);
      refreshChrome({ replay: appState.replay });
      sendReplayControl({ action: "speed", speed });
    });
  }

  /* --------------------------------------------------- Snapshot & Event Bus */
  function applySnapshot(snap) {
    if (!snap || typeof snap !== "object") return;
    appState.gotSnapshot = true;
    const prevSelected = roster.selectedAgentId;
    office.reset();

    if (snap.coordinator) {
      office.coordinator.setMeta(snap.coordinator);
    }

    const agents = Array.isArray(snap.agents) ? snap.agents : [];
    for (const a of agents) {
      if (!a || !a.id) continue;
      const w = office.spawn(a.id, a.name, a.character);
      if (a.text) w.setText(a.text);
      w.setTask(a.task || a.name);
      w.setHistory(a.history || []);
      w.applyTelemetry(a);

      if (a.state === "working" || a.state === "spawning" || a.state === "recalled") {
        office.placeWorkingImmediately(w);
      } else if (a.state === "stalled") {
        office.placeStalledImmediately(w);
      } else if (a.state === "failed" || a.state === "failed_back" || a.state === "failed_idle") {
        office.placeFailedImmediately(w);
      } else if (a.state === "completed" || a.state === "resting" || a.state === "rest_walk" || a.state === "delivering" || a.state === "celebrating") {
        office.placeRestingImmediately(w);
      } else {
        office.placeWorkingImmediately(w);
      }
    }

    roster.setDeliverables(snap.deliverables || []);
    roster.setCollisions(snap.collisions || []);
    refreshChrome(snap);
    roster.sync();

    if (prevSelected && office.get(prevSelected)) {
      roster.openDrawer(prevSelected, { moveFocus: false });
    } else if (prevSelected) {
      roster.closeDrawer(false);
    }
  }

  function handleEvent(type, msg) {
    if (!msg || typeof msg !== "object") return;
    const evtType = type || msg.type;
    const now = performance.now();

    switch (evtType) {
      case "snapshot": {
        applySnapshot(msg);
        fetchSessions();
        break;
      }

      case "spawn": {
        const a = msg.agent || msg;
        if (!a.id) break;
        const w = office.spawn(a.id, a.name, a.character);
        w.setTask(a.task || a.name);
        w.applyTelemetry(a);
        if (a.history) w.setHistory(a.history);
        w.setText(a.text || "Arriving in Waddle Dee Town…", now);
        refreshChrome();
        roster.sync();
        break;
      }

      case "task": {
        const w = office.get(msg.id);
        if (w) {
          w.setTask(msg.task);
          roster.sync();
        }
        break;
      }

      case "progress": {
        const w = office.get(msg.id);
        if (w) {
          w.recoverIfStalled();
          w.appendProgress(msg.text, now);
          if (msg.text && !w.bubble.text) w.setText(msg.text, now);
          roster.sync();
        }
        break;
      }

      case "output": {
        const w = office.get(msg.id);
        if (w) {
          w.recoverIfStalled();
          w.setText(msg.text, now);
          roster.sync();
        }
        break;
      }

      case "telemetry": {
        const w = office.get(msg.id);
        if (w) {
          const prevNeedsApproval = Boolean(w.needsApproval);
          const prevCollisions = roster.collisions.length;
          w.applyTelemetry(msg);
          if (Array.isArray(msg.collisions)) {
            roster.setCollisions(msg.collisions);
            if (appState.gotSnapshot && !appState.demo && msg.collisions.length > prevCollisions) {
              chimes.play("alert");
              sendDesktopNotification("Kirby Agents — File Conflict", `${msg.collisions.length} active file conflict(s) detected`, "kirby-collision");
            }
          }
          if (!prevNeedsApproval && w.needsApproval && appState.gotSnapshot && !appState.demo) {
            chimes.play("alert");
            showToast("warn", `✋ ${w.name} needs approval`, w.id);
            sendDesktopNotification("Kirby Agents — Approval Needed", `${w.name}: ${w.approvalPrompt || "Waiting for approval"}`, `kirby-approval-${w.id}`);
          }
          roster.sync();
        }
        break;
      }

      case "deliverable": {
        if (msg.deliverable) {
          roster.prependDeliverable(msg.deliverable);
        }
        break;
      }

      case "state": {
        const w = office.get(msg.id);
        if (!w) break;
        if (msg.character) w.updateCharacter(msg.character);
        if (msg.activity) w.activity = String(msg.activity);
        if (msg.completedAt !== undefined) w.completedAt = msg.completedAt;
        if (msg.reason) w.lastError = String(msg.reason);
        if (msg.summary || msg.text || msg.reason) {
          w.setText(msg.summary || msg.text || msg.reason, now);
        }

        if (msg.state === "completed") {
          w.needsApproval = false;
          w.onCompleted(now);
          if (appState.gotSnapshot && !appState.demo) {
            chimes.play("complete");
            showToast("ok", `${w.name} delivered to the Pavilion`, w.id);
          }
        } else if (msg.state === "recalled" || msg.state === "working") {
          w.needsApproval = false;
          if (w.state === "stalled") w.recoverIfStalled();
          else w.onRecalled();
        } else if (msg.state === "stalled") {
          w.onStalled();
          if (appState.gotSnapshot && !appState.demo) {
            chimes.play("alert");
            showToast("warn", `${w.name} stalled — needs attention`, w.id);
            sendDesktopNotification("Kirby Agents — Agent Stalled", `${w.name} needs attention`, `kirby-stalled-${w.id}`);
          }
        } else if (msg.state === "failed") {
          w.needsApproval = false;
          w.onFailed(now);
          if (appState.gotSnapshot && !appState.demo) {
            chimes.play("alert");
            showToast("err", `${w.name} failed`, w.id);
            sendDesktopNotification("Kirby Agents — Agent Failed", `${w.name}: ${w.lastError || "Task failed"}`, `kirby-failed-${w.id}`);
          }
        } else if (msg.state === "resting") {
          w.needsApproval = false;
          office.placeRestingImmediately(w);
        }
        refreshChrome();
        roster.sync();
        break;
      }

      case "session": {
        refreshChrome(msg);
        fetchSessions();
        break;
      }

      case "reset": {
        office.reset();
        roster.setDeliverables([]);
        roster.setCollisions([]);
        roster.closeDrawer(false);
        roster.closeInbox(false);
        refreshChrome();
        roster.sync();
        break;
      }
    }
  }

  async function fetchInitialState() {
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (!res.ok) return;
      const state = await res.json();
      applySnapshot(state);
    } catch {
      // SSE reconnect flow will notify if server is unreachable
    }
  }

  /* --------------------------------------------------- SSE Connection Loop */
  let es = null;
  let retries = 0;

  function connectSSE() {
    if (es) es.close();
    es = new EventSource("/events");

    es.onopen = () => {
      retries = 0;
      if (offlineHintEl) offlineHintEl.classList.add("hidden");
    };

    es.onerror = () => {
      setConn("pill-err", "Disconnected");
      retries += 1;
      if (retries >= 4) {
        if (offlineHintEl) offlineHintEl.classList.remove("hidden");
        es.close();
      }
    };

    // Handle unnamed default SSE messages carrying { type, ... }
    es.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      handleEvent(msg.type, msg);
    };

    // Also handle named SSE events (event: snapshot / spawn / ...)
    for (const evtName of SSE_EVENT_TYPES) {
      es.addEventListener(evtName, (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }
        handleEvent(evtName, msg);
      });
    }
  }

  if (reloadBtn) {
    reloadBtn.addEventListener("click", () => {
      retries = 0;
      if (offlineHintEl) offlineHintEl.classList.add("hidden");
      setConn("pill-warn", "Reconnecting…");
      fetchInitialState();
      connectSSE();
    });
  }

  /* --------------------------------------------------- Canvas Interactions */
  function canvasPoint(ev) {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const scale = Math.min(r.width / LAYOUT.W, r.height / LAYOUT.H);
    const left = r.left + (r.width - LAYOUT.W * scale) / 2;
    const top = r.top + (r.height - LAYOUT.H * scale) / 2;
    const x = (ev.clientX - left) / scale;
    const y = (ev.clientY - top) / scale;
    if (x < 0 || x > LAYOUT.W || y < 0 || y > LAYOUT.H) return null;
    return { x, y };
  }

  canvas.addEventListener("click", (ev) => {
    const pt = canvasPoint(ev);
    if (!pt) {
      roster.closeDrawer(false);
      roster.closeInbox(false);
      return;
    }
    const hit = office.hitTestWorker(pt.x, pt.y);
    if (hit) {
      roster.openDrawer(hit.id, { moveFocus: true });
    } else if (office.hitTestPavilion(pt.x, pt.y)) {
      roster.openInbox({ moveFocus: true });
    } else {
      roster.closeDrawer(false);
      roster.closeInbox(false);
    }
  });

  canvas.addEventListener("mousemove", (ev) => {
    const pt = canvasPoint(ev);
    const hit = pt ? office.hitTestWorker(pt.x, pt.y) : null;
    const hitPav = pt && !hit && office.hitTestPavilion(pt.x, pt.y);
    office.hoveredId = hit ? hit.id : null;
    canvas.style.cursor = (hit || hitPav) ? "pointer" : "default";
  });

  canvas.addEventListener("mouseleave", () => {
    office.hoveredId = null;
    canvas.style.cursor = "default";
  });

  /* ------------------------------------------------------------ Render Loop */
  let lastNow = performance.now();
  let lastStateSync = 0;

  function frame(now) {
    const dt = Math.min(100, Math.max(0, now - lastNow));
    lastNow = now;

    office.update(now, dt);

    ctx.clearRect(0, 0, LAYOUT.W, LAYOUT.H);
    scene.draw(ctx, now);
    office.draw(ctx, now);

    // Periodically sync roster badges as workers transition locally (e.g. delivering -> celebrating -> resting)
    if (now - lastStateSync > 400) {
      lastStateSync = now;
      roster.sync();
    }

    requestAnimationFrame(frame);
  }

  // Initial sunny pastel loading screen before Waddle Dee Town sprites settle
  ctx.fillStyle = "#E6F6FF";
  ctx.fillRect(0, 0, LAYOUT.W, LAYOUT.H);
  ctx.fillStyle = "#291D38";
  ctx.font = "700 18px 'Inter', sans-serif";
  ctx.fillText("Opening Waddle Dee Town…", 44, 66);

  // Start rendering immediately with graceful fallbacks while town sprites finish loading
  scene.build();
  requestAnimationFrame(frame);

  loadTownSprites().then(() => {
    scene.dirty = true;
  });

  fetchInitialState().finally(() => {
    fetchSessions();
    connectSSE();
  });

  // Periodically refresh session list when live
  setInterval(() => {
    if (!appState.demo) fetchSessions();
  }, 15000);
}

boot();
