/* Kirby Agents — application boot, preferences, topbar chrome, render loop, and debug hook. */

import { loadTownSprites } from "./sprites.js";
import { Scene } from "./scene.js";
import { Office } from "./actors.js";
import { TownCamera } from "./camera.js";
import { RosterController } from "./roster.js";
import { createChimePlayer } from "./chimes.js";
import {
  initSplitResizer,
  initSoundToggle,
  createDesktopNotifier,
  createToastNotifier,
} from "./chrome-controls.js";
import { buildOfficeDebugSnapshot } from "./debug-hook.js";
import { createStageHud } from "./stage-hud.js";
import { createEventStream } from "./event-stream.js";

function boot() {
  const canvas = /** @type {HTMLCanvasElement | null} */ (document.getElementById("office-canvas"));
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  const connPill = document.getElementById("conn-pill");
  const privacyPillEl = document.getElementById("privacy-pill");
  const sessionLabelEl = document.getElementById("session-label");
  const agentCountEl = document.getElementById("agent-count");
  const coordinatorChipEl = document.getElementById("coordinator-chip");
  const topbarSessionSlotEl = document.getElementById("topbar-session-slot");
  const sessionPickerEl = document.getElementById("session-picker");
  const settingsToggleBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById("settings-toggle"));
  const settingsPopoverEl = document.getElementById("settings-popover");
  const settingsSessionSlotEl = document.getElementById("settings-session-slot");
  const harnessFilterEl = /** @type {HTMLSelectElement | null} */ (document.getElementById("harness-filter"));
  const sessionSelectEl = document.getElementById("session-select");
  const replayControlsEl = document.getElementById("replay-controls");
  const replayToggleBtn = document.getElementById("replay-toggle");
  const replaySpeedSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById("replay-speed"));
  const soundToggleBtn = document.getElementById("sound-toggle");
  const soundLabelEl = document.getElementById("sound-label");
  const notifyToggleBtn = document.getElementById("notify-toggle");
  const notifyLabelEl = document.getElementById("notify-label");
  const redactPillEl = document.getElementById("redact-pill");
  const modeToggleBtn = document.getElementById("mode-toggle");
  const modeLabelEl = document.getElementById("mode-label");
  const privacyToggleBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById("privacy-toggle"));
  const privacyLabelEl = document.getElementById("privacy-label");
  const pacingToggleBtn = document.getElementById("pacing-toggle");
  const pacingLabelEl = document.getElementById("pacing-label");
  const layoutToggleBtn = document.getElementById("layout-toggle");
  const layoutLabelEl = document.getElementById("layout-label");
  const restingToggleBtn = document.getElementById("resting-toggle");
  const restingLabelEl = document.getElementById("resting-label");
  const rosterToggleBtn = document.getElementById("roster-toggle");
  const rosterCloseBtn = document.getElementById("roster-close");
  const workspaceEl = document.getElementById("workspace");
  const stageWrapEl = document.getElementById("stage-wrap");
  const splitResizerEl = document.getElementById("split-resizer");
  const toastRegionEl = document.getElementById("toast-region");
  const idleHintEl = document.getElementById("idle-hint");
  const idleDoctorEl = document.getElementById("idle-doctor");
  const offlineHintEl = document.getElementById("offline-hint");
  const reloadBtn = document.getElementById("reload-btn");

  const hudElements = {
    hoverTipEl: document.getElementById("stage-hover-tip"),
    hoverTipNameEl: document.getElementById("hover-tip-name"),
    hoverTipStatusEl: document.getElementById("hover-tip-status"),
    hoverTipDetailEl: document.getElementById("hover-tip-detail"),
    edgeAlertLeftBtn: document.getElementById("edge-alert-left"),
    edgeAlertLeftLabelEl: document.getElementById("edge-alert-left-label"),
    edgeAlertRightBtn: document.getElementById("edge-alert-right"),
    edgeAlertRightLabelEl: document.getElementById("edge-alert-right-label"),
    districtNavEl: document.getElementById("district-nav"),
    districtBtns: [...document.querySelectorAll(".district-btn")],
  };

  const office = new Office();
  const scene = new Scene();
  const camera = new TownCamera();

  let currentDpr = 1;
  let hiddenAtMs = 0;

  function syncCanvasSize() {
    if (!stageWrapEl) return;
    const rect = stageWrapEl.getBoundingClientRect();
    const w = Math.max(120, Math.round(rect.width));
    const h = Math.max(120, Math.round(rect.height));
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    currentDpr = dpr;
    camera.setViewport(w, h);
  }

  function focusWorkerIfOffscreen(agentId) {
    const w = office.get(agentId);
    if (!w) return;
    const pos = w.seatPosition();
    if (!camera.isWorldPointVisible(pos.x, pos.y, 28)) {
      camera.jumpTo(pos.x, pos.y, performance.now(), 320);
    }
  }

  // URL parameter overrides (?kiosk=1, ?roster=1, ?layout=stage|auto|grid, ?mode=auto|knowledge|swe, ?privacy=1, ?pacing=calm|all|quiet)
  const urlParams = new URLSearchParams(window.location.search);
  const kioskParam = urlParams.get("kiosk");
  const kioskMode = urlParams.has("kiosk") && kioskParam !== "0" && kioskParam !== "false";
  if (kioskMode) {
    document.body.classList.add("kiosk-mode");
  }

  const DISPLAY_MODES = ["auto", "knowledge", "swe"];
  const DISPLAY_MODE_LABELS = { auto: "Auto", knowledge: "Studio", swe: "Code" };
  let savedDisplayMode = "";
  let savedPrivacy = false;
  let savedPacing = "";
  let savedHideResting = false;
  try {
    savedDisplayMode = window.localStorage.getItem("kirbyAgents.displayMode") || "";
    savedPrivacy = window.localStorage.getItem("kirbyAgents.privacyMode") === "true";
    savedPacing = window.localStorage.getItem("kirbyAgents.focusPacing") || "";
    savedHideResting = window.localStorage.getItem("kirbyAgents.hideResting") === "true";
  } catch {
    savedDisplayMode = "";
    savedPrivacy = false;
    savedPacing = "";
    savedHideResting = false;
  }
  const urlActiveOnly = urlParams.get("activeOnly");
  let hideResting = urlParams.has("activeOnly")
    ? (urlActiveOnly !== "0" && urlActiveOnly !== "false")
    : savedHideResting;
  const urlDisplayMode = (urlParams.get("mode") || "").toLowerCase();
  let displayMode = DISPLAY_MODES.includes(urlDisplayMode)
    ? urlDisplayMode
    : (DISPLAY_MODES.includes(savedDisplayMode) ? savedDisplayMode : "auto");
  office.displayMode = displayMode;

  const urlPrivacyParam = urlParams.get("privacy");
  let userPrivacyMode = urlParams.has("privacy")
    ? (urlPrivacyParam !== "0" && urlPrivacyParam !== "false")
    : savedPrivacy;

  const PACING_MODES = ["calm", "all", "quiet"];
  const PACING_LABELS = { calm: "Calm", all: "Live", quiet: "Quiet" };
  const PACING_ICONS = { calm: "☾", all: "♪", quiet: "×" };
  const urlPacing = (urlParams.get("pacing") || "").toLowerCase();
  let focusPacing = PACING_MODES.includes(urlPacing)
    ? urlPacing
    : (PACING_MODES.includes(savedPacing) ? savedPacing : "calm");

  const LAYOUT_MODES = ["stage", "auto", "grid"];
  const LAYOUT_LABELS = { stage: "Town", auto: "Split", grid: "Grid" };
  const urlLayout = urlParams.get("layout");
  const rosterParam = urlParams.get("roster");
  let layoutMode = LAYOUT_MODES.includes(urlLayout) ? urlLayout : "stage";
  let rosterOpen = rosterParam === "1" || rosterParam === "true" || urlLayout === "auto" || urlLayout === "grid";

  function applyWorkspaceState() {
    if (workspaceEl) {
      workspaceEl.dataset.layout = layoutMode;
      workspaceEl.dataset.roster = rosterOpen ? "open" : "closed";
    }
    if (layoutLabelEl) {
      layoutLabelEl.textContent = LAYOUT_LABELS[layoutMode] || "Town";
    }
    if (rosterToggleBtn) {
      rosterToggleBtn.setAttribute("aria-expanded", String(rosterOpen));
      rosterToggleBtn.setAttribute("aria-pressed", String(rosterOpen));
    }
    window.requestAnimationFrame(() => syncCanvasSize());
  }

  function setRosterOpen(nextOpen, { mode = null } = {}) {
    rosterOpen = Boolean(nextOpen);
    if (mode && LAYOUT_MODES.includes(mode)) {
      layoutMode = mode;
    } else if (rosterOpen && layoutMode === "stage") {
      layoutMode = "auto";
    } else if (!rosterOpen && window.innerWidth > 820) {
      layoutMode = "stage";
    }
    applyWorkspaceState();
  }

  function applyLayoutMode(nextMode) {
    layoutMode = LAYOUT_MODES.includes(nextMode) ? nextMode : "stage";
    rosterOpen = layoutMode !== "stage";
    applyWorkspaceState();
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
  let stream;
  let pickerPrivacy;

  /** @type {(kind: string, message: string) => void} */
  let showToast = () => {};
  const chimes = createChimePlayer();
  const roster = new RosterController(office, {
    displayMode,
    privacyMode: userPrivacyMode,
    onRowClick(agentId) {
      focusWorkerIfOffscreen(agentId);
      if (rosterOpen && window.innerWidth <= 820) {
        setRosterOpen(false);
      }
    },
    onTreatWorker(agentId, kind) {
      const w = office.get(agentId);
      if (!w) return;
      w.giveTreat(kind || "coffee", performance.now());
      focusWorkerIfOffscreen(agentId);
      chimes.play("treat");
    },
    onNotify(kind, message) {
      showToast(kind, message);
    },
  });
  showToast = createToastNotifier(toastRegionEl, (agentId) => {
    roster.openDrawer(agentId, { moveFocus: true });
  });

  initSplitResizer(splitResizerEl);
  initSoundToggle(soundToggleBtn, soundLabelEl, chimes);
  const sendDesktopNotification = createDesktopNotifier(
    notifyToggleBtn,
    notifyLabelEl,
    () => appState.demo
  );

  const stageHud = createStageHud({
    canvas,
    stageWrapEl,
    office,
    camera,
    roster,
    getDisplayMode: () => displayMode,
    elements: hudElements,
    chimes,
  });

  function isPrivacyActive() {
    return Boolean(appState.redact || userPrivacyMode);
  }

  function syncPrivacyUi() {
    const active = isPrivacyActive();
    const locked = Boolean(appState.redact);
    office.privacyMode = active;
    roster.setPrivacyMode(active);
    if (pickerPrivacy !== active) {
      pickerPrivacy = active;
      stream?.renderSessions();
      if (active) {
        stageHud.hideHoverTip();
        toastRegionEl?.replaceChildren();
      }
    }
    if (privacyPillEl) {
      privacyPillEl.classList.toggle("hidden", !active);
      privacyPillEl.textContent = locked ? "🔒 Redacted" : "🔒 Safe";
    }
    if (privacyToggleBtn) {
      privacyToggleBtn.setAttribute("aria-pressed", String(active));
      privacyToggleBtn.disabled = locked;
    }
    if (privacyLabelEl) {
      privacyLabelEl.textContent = locked ? "Locked" : (active ? "Meeting On" : "Share Safe");
    }
  }

  function togglePrivacyMode() {
    if (appState.redact) return;
    userPrivacyMode = !userPrivacyMode;
    try {
      window.localStorage.setItem("kirbyAgents.privacyMode", String(userPrivacyMode));
    } catch {
      /* ignore */
    }
    refreshChrome();
  }

  function applyFocusPacing(nextPacing) {
    const pacing = PACING_MODES.includes(nextPacing) ? nextPacing : "calm";
    if (focusPacing !== pacing) stream?.clearCalmDigest();
    focusPacing = pacing;
    const label = PACING_LABELS[focusPacing] || "Calm";
    if (pacingLabelEl) pacingLabelEl.textContent = label;
    if (pacingToggleBtn) {
      pacingToggleBtn.setAttribute("aria-pressed", String(focusPacing !== "all"));
    }
    try {
      window.localStorage.setItem("kirbyAgents.focusPacing", focusPacing);
    } catch {
      /* ignore */
    }
  }

  function cycleFocusPacing() {
    const next = PACING_MODES[(PACING_MODES.indexOf(focusPacing) + 1) % PACING_MODES.length];
    applyFocusPacing(next);
  }

  function applyDisplayMode(nextMode) {
    displayMode = DISPLAY_MODES.includes(nextMode) ? nextMode : "auto";
    office.displayMode = displayMode;
    roster.setDisplayMode(displayMode);
    const label = DISPLAY_MODE_LABELS[displayMode] || "Auto";
    if (modeLabelEl) modeLabelEl.textContent = label;
    try {
      window.localStorage.setItem("kirbyAgents.displayMode", displayMode);
    } catch {
      /* ignore */
    }
  }

  function syncResponsiveSessionPicker() {
    if (!sessionPickerEl || !topbarSessionSlotEl || !settingsSessionSlotEl) return;
    const narrow = window.innerWidth <= 600;
    if (narrow) {
      if (sessionPickerEl.parentElement !== settingsSessionSlotEl) {
        settingsSessionSlotEl.appendChild(sessionPickerEl);
      }
      settingsSessionSlotEl.classList.remove("hidden");
    } else {
      if (sessionPickerEl.parentElement !== topbarSessionSlotEl) {
        topbarSessionSlotEl.appendChild(sessionPickerEl);
      }
      settingsSessionSlotEl.classList.add("hidden");
    }
  }

  // Fallback for browsers without the native Popover API.
  if (settingsToggleBtn && settingsPopoverEl && !Object.hasOwn(HTMLElement.prototype, "popover")) {
    settingsToggleBtn.addEventListener("click", () => {
      settingsPopoverEl.classList.toggle(":popover-open");
    });
  }

  async function loadDoctorStatus() {
    if (!idleDoctorEl || appState.demo) return;
    try {
      const res = await fetch("/api/doctor", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const harnesses = data && typeof data.harnesses === "object" ? data.harnesses : {};
      const labels = {
        codex: "Codex",
        "claude-code": "Claude",
        antigravity: "Antigravity",
        opencode: "OpenCode",
        "gemini-cli": "Gemini CLI",
      };
      idleDoctorEl.replaceChildren();
      for (const [key, info] of Object.entries(harnesses)) {
        if (!info || typeof info !== "object") continue;
        const ok = Boolean(info.hooksConfigured || info.mcpConfigured || info.pluginConfigured);
        const chip = document.createElement("span");
        chip.className = `doctor-chip ${ok ? "doctor-chip-ok" : (info.present ? "doctor-chip-warn" : "")}`.trim();
        const status = ok ? "✓" : (info.present ? "○" : "–");
        chip.textContent = `${status} ${labels[key] || key}`;
        idleDoctorEl.appendChild(chip);
      }
    } catch {
      /* non-fatal */
    }
  }

  function applyRestingVisibility() {
    office.hideResting = hideResting;
    if (restingToggleBtn) {
      restingToggleBtn.setAttribute("aria-pressed", String(hideResting));
    }
    if (restingLabelEl) {
      restingLabelEl.textContent = hideResting ? "Active" : "All";
    }
    stageHud.updateHudOverlays();
  }

  applyDisplayMode(displayMode);
  applyFocusPacing(focusPacing);
  applyWorkspaceState();
  applyRestingVisibility();
  syncResponsiveSessionPicker();
  syncPrivacyUi();

  function toggleRestingVisibility() {
    hideResting = !hideResting;
    try {
      window.localStorage.setItem("kirbyAgents.hideResting", String(hideResting));
    } catch {
      /* ignore */
    }
    applyRestingVisibility();
  }

  function cycleDisplayMode() {
    const next = DISPLAY_MODES[(DISPLAY_MODES.indexOf(displayMode) + 1) % DISPLAY_MODES.length];
    applyDisplayMode(next);
  }

  if (modeToggleBtn) modeToggleBtn.addEventListener("click", cycleDisplayMode);
  if (privacyToggleBtn) privacyToggleBtn.addEventListener("click", togglePrivacyMode);
  if (pacingToggleBtn) pacingToggleBtn.addEventListener("click", cycleFocusPacing);
  if (restingToggleBtn) restingToggleBtn.addEventListener("click", toggleRestingVisibility);

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      hiddenAtMs = Date.now();
    } else if (hiddenAtMs > 0) {
      const awayMs = Date.now() - hiddenAtMs;
      hiddenAtMs = 0;
      const unread = roster.getUnreadDeliverablesCount();
      const gate = office.getGateWaitingCount();
      if (awayMs >= 15000 && (unread > 0 || gate > 0)) {
        const mins = Math.max(1, Math.round(awayMs / 60000));
        const parts = [];
        if (unread > 0) parts.push(`${unread} ready`);
        if (gate > 0) parts.push(`${gate} waiting at Star Gate`);
        roster.setAwayBannerText(`While you were away (${mins}m): ${parts.join(" · ")}`);
      }
    }
  });

  if (layoutToggleBtn) {
    layoutToggleBtn.addEventListener("click", () => {
      const next = LAYOUT_MODES[(LAYOUT_MODES.indexOf(layoutMode) + 1) % LAYOUT_MODES.length];
      applyLayoutMode(next);
    });
  }

  if (rosterToggleBtn) {
    rosterToggleBtn.addEventListener("click", () => {
      setRosterOpen(!rosterOpen);
    });
  }

  if (rosterCloseBtn) {
    rosterCloseBtn.addEventListener("click", () => {
      setRosterOpen(false);
      if (rosterToggleBtn) rosterToggleBtn.focus();
    });
  }

  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !ev.defaultPrevented && rosterOpen && !roster.inboxOpen && !roster.selectedAgentId) {
      ev.preventDefault();
      setRosterOpen(false);
      if (rosterToggleBtn) rosterToggleBtn.focus();
    }
  });

  /* -------------------------------------------------- Debug Inspection Hook */
  const debugFn = () =>
    buildOfficeDebugSnapshot({
      office,
      camera,
      roster,
      appState,
      getUiState: () => ({
        privacyMode: isPrivacyActive(),
        focusPacing,
        kioskMode,
        displayMode,
        layoutMode,
        rosterOpen,
        offscreenAlerts: stageHud.getOffscreenCounts(),
      }),
    });
  /** @type {any} */ (window).__officeDebug = debugFn;
  /** @type {any} */ (window).__kirbyDebug = debugFn;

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
    syncPrivacyUi();
    if (redactPillEl) {
      redactPillEl.classList.toggle("hidden", !appState.redact);
    }

    const n = office.workers.size;
    if (agentCountEl) {
      agentCountEl.textContent = String(n);
    }
    if (sessionLabelEl) {
      const lbl = isPrivacyActive()
        ? "Meeting Mode · Private Session"
        : (appState.sessionLabel || (appState.demo ? "Kirby Agents Demo" : "Waiting for session"));
      sessionLabelEl.textContent = lbl;
      sessionLabelEl.title = lbl;
    }
    if (coordinatorChipEl) {
      coordinatorChipEl.textContent = `Coordinator: ${office.coordinator.meta.displayName}`;
    }
    if (meta) {
      if (appState.replay.active) {
        setConn("pill-ok", appState.replay.paused ? "Paused" : `Replay ${appState.replay.speed}x`);
      } else if (appState.demo) {
        setConn("pill-ok", "Demo");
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

  stream = createEventStream({
    office,
    roster,
    appState,
    chimes,
    elements: {
      harnessFilterEl,
      sessionSelectEl,
      offlineHintEl,
      reloadBtn,
      replayToggleBtn,
      replaySpeedSelect,
    },
    callbacks: {
      setConn,
      updateReplayControls,
      refreshChrome,
      showToast,
      sendDesktopNotification,
      isPrivacyActive,
      getFocusPacing: () => focusPacing,
    },
  });

  /* --------------------------------------------------- Sizing & Render Loop */
  syncCanvasSize();
  if (typeof window.ResizeObserver === "function" && stageWrapEl) {
    const ro = new window.ResizeObserver(() => {
      syncCanvasSize();
      stageHud.updateHudOverlays();
    });
    ro.observe(stageWrapEl);
  }
  window.addEventListener("resize", () => {
    syncResponsiveSessionPicker();
    syncCanvasSize();
    stageHud.updateHudOverlays();
  });

  let lastNow = performance.now();
  let lastStateSync = 0;
  let lastHudSync = 0;

  function frame(now) {
    const dt = Math.min(100, Math.max(0, now - lastNow));
    lastNow = now;

    camera.update(now);
    office.update(now, dt);

    ctx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, camera.viewW, camera.viewH);

    const viewBounds = camera.getVisibleWorldBounds();
    ctx.save();
    camera.applyTransform(ctx);
    scene.draw(ctx, now, viewBounds);
    office.draw(ctx, now);
    ctx.restore();

    if (now - lastHudSync > 120) {
      lastHudSync = now;
      stageHud.updateHudOverlays();
    }

    // Periodically sync roster badges as workers transition locally (e.g. delivering -> celebrating -> resting)
    if (now - lastStateSync > 400) {
      lastStateSync = now;
      roster.sync();
    }

    requestAnimationFrame(frame);
  }

  // Initial sunny pastel loading paint before Waddle Dee Town sprites settle
  ctx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);
  ctx.fillStyle = "#86D4FF";
  ctx.fillRect(0, 0, camera.viewW, camera.viewH);
  ctx.fillStyle = "#291D38";
  ctx.font = "700 16px 'Inter', sans-serif";
  ctx.fillText("Opening Waddle Dee Town…", 24, 42);

  // Start rendering immediately with graceful fallbacks while town sprites finish loading
  scene.build();
  requestAnimationFrame(frame);

  loadTownSprites().then(() => {
    scene.dirty = true;
  });

  stream.connectSSE();
  stream.fetchSessions();
  stream.fetchInitialState().finally(() => {
    stageHud.updateHudOverlays();
    loadDoctorStatus();
  });

  // Periodically refresh session list when live
  setInterval(() => {
    if (!appState.demo) stream.fetchSessions();
  }, 15000);
}

boot();
