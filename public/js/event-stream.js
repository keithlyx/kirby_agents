/* Kirby Agents — REST API client (/api/state, /api/sessions, /api/replay),
   SSE connection manager, snapshot hydrator, and live event bus. */

import { formatHarnessLabel } from "./ui-format.js";

const MAX_VISIBLE_SESSIONS = 20;
const SHOW_MORE_VALUE = "__show_more__";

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

export function createEventStream({
  office,
  roster,
  appState,
  chimes,
  elements,
  callbacks,
}) {
  const {
    harnessFilterEl = null,
    sessionSelectEl,
    offlineHintEl,
    reloadBtn,
    replayToggleBtn,
    replaySpeedSelect,
  } = elements;
  const {
    setConn,
    updateReplayControls,
    refreshChrome,
    showToast,
    sendDesktopNotification,
    isPrivacyActive,
    getFocusPacing,
  } = callbacks;

  let pendingCalmCompletions = 0;
  let sessionListRequest = 0;
  let sessionSelection = 0;
  let pendingSessionId = null;
  let selectionQueue = Promise.resolve();
  let listedSessionId = null;
  let hasSessionList = false;
  let stateRequest = 0;
  let replayRequest = 0;
  let streamRevision = 0;
  let es = null;
  let streamReady = false;
  let retries = 0;
  let harnessFilter = "all";
  let showAllOlder = false;
  let lastHarnessRenderKey = "";
  let lastSessionRenderKey = "";
  try {
    harnessFilter = globalThis.localStorage?.getItem("kirbyAgents.harnessFilter") || "all";
  } catch {
    harnessFilter = "all";
  }

  function makeSessionOption(s, currentId, privacy, getPrivateIndex) {
    const opt = document.createElement("option");
    opt.value = s.id;
    const prefix = s.active ? "● " : "";
    const label = privacy
      ? (s.id === "__all__" ? "All live sessions" : `Private session ${getPrivateIndex()}`)
      : (s.label || s.id);
    opt.textContent = `${prefix}${label}`;
    if (s.id === currentId) opt.selected = true;
    return opt;
  }

  function renderSessions() {
    if (!sessionSelectEl || !hasSessionList) return;
    const list = appState.sessions;
    const currentId = pendingSessionId ?? listedSessionId ?? appState.sessionId;
    const privacy = isPrivacyActive();

    const allTownEntry = list.find((s) => s.id === "__all__") || null;
    const realSessions = list.filter((s) => s.id !== "__all__");
    const harnessCounts = new Map();
    for (const s of realSessions) {
      const h = s.harness || "other";
      harnessCounts.set(h, (harnessCounts.get(h) || 0) + 1);
    }

    if (harnessFilter !== "all" && !harnessCounts.has(harnessFilter)) {
      harnessFilter = "all";
    }

    if (harnessFilterEl) {
      const harnessKey = JSON.stringify({
        hidden: harnessCounts.size <= 1,
        filter: harnessFilter,
        total: realSessions.length,
        entries: [...harnessCounts.entries()],
      });
      if (harnessKey !== lastHarnessRenderKey) {
        lastHarnessRenderKey = harnessKey;
        harnessFilterEl.replaceChildren();
        const allOpt = document.createElement("option");
        allOpt.value = "all";
        allOpt.textContent = `All tools (${realSessions.length})`;
        if (harnessFilter === "all") allOpt.selected = true;
        harnessFilterEl.appendChild(allOpt);
        for (const [h, count] of harnessCounts) {
          const opt = document.createElement("option");
          opt.value = h;
          opt.textContent = `${formatHarnessLabel(h)} (${count})`;
          if (h === harnessFilter) opt.selected = true;
          harnessFilterEl.appendChild(opt);
        }
        harnessFilterEl.value = harnessFilter;
        harnessFilterEl.classList.toggle("hidden", harnessCounts.size <= 1);
      }
    }

    if (list.length === 0) {
      const emptyLabel = privacy ? "Private session" : (appState.demo ? "Synthetic Demo" : (appState.sessionLabel || "No sessions"));
      const emptyKey = JSON.stringify({ empty: true, emptyLabel });
      if (emptyKey !== lastSessionRenderKey) {
        lastSessionRenderKey = emptyKey;
        sessionSelectEl.replaceChildren();
        const opt = document.createElement("option");
        opt.value = "";
        opt.textContent = emptyLabel;
        sessionSelectEl.appendChild(opt);
        sessionSelectEl.value = "";
        sessionSelectEl.disabled = true;
      }
      return;
    }

    const filtered = harnessFilter === "all"
      ? realSessions
      : realSessions.filter((s) => (s.harness || "other") === harnessFilter);

    const visible = showAllOlder ? filtered : filtered.slice(0, MAX_VISIBLE_SESSIONS);
    const showAllTown = Boolean(allTownEntry && harnessFilter === "all");
    const activeInFiltered = visible.some((s) => s.id === currentId);
    const activeInAllFiltered = filtered.some((s) => s.id === currentId);
    const activeOutsideSlice = harnessFilter === "all" && !activeInFiltered && activeInAllFiltered
      ? filtered.find((s) => s.id === currentId) || null
      : null;
    const displayed = activeOutsideSlice ? [...visible, activeOutsideSlice] : visible;
    const hiddenCount = Math.max(0, filtered.length - visible.length);
    const needsSwitchPlaceholder = harnessFilter !== "all" && !displayed.some((s) => s.id === currentId);
    const grouped = harnessFilter === "all" && harnessCounts.size > 1;
    const nextValue = displayed.some((s) => s.id === currentId) || (showAllTown && currentId === "__all__")
      ? String(currentId)
      : "";

    const sessionKey = JSON.stringify({
      privacy,
      grouped,
      harnessFilter,
      showAllOlder,
      showAllTown,
      needsSwitchPlaceholder,
      hiddenCount,
      nextValue,
      allTown: showAllTown ? [allTownEntry.id, allTownEntry.label, Boolean(allTownEntry.active)] : null,
      items: displayed.map((s) => [s.id, s.harness || "other", s.label || "", Boolean(s.active)]),
    });
    if (sessionKey === lastSessionRenderKey) {
      return;
    }
    lastSessionRenderKey = sessionKey;

    sessionSelectEl.replaceChildren();
    let privateIndex = 0;
    const nextPrivateIndex = () => ++privateIndex;

    if (needsSwitchPlaceholder) {
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.disabled = true;
      placeholder.selected = true;
      placeholder.textContent = `Switch to ${formatHarnessLabel(harnessFilter)}…`;
      sessionSelectEl.appendChild(placeholder);
    }

    if (showAllTown) {
      sessionSelectEl.appendChild(makeSessionOption(allTownEntry, currentId, privacy, nextPrivateIndex));
    }

    if (grouped) {
      const groups = new Map();
      for (const s of displayed) {
        const h = s.harness || "other";
        let group = groups.get(h);
        if (!group) {
          group = document.createElement("optgroup");
          group.label = formatHarnessLabel(h);
          groups.set(h, group);
        }
        group.appendChild(makeSessionOption(s, currentId, privacy, nextPrivateIndex));
      }
      for (const group of groups.values()) {
        sessionSelectEl.appendChild(group);
      }
    } else {
      for (const s of displayed) {
        sessionSelectEl.appendChild(makeSessionOption(s, currentId, privacy, nextPrivateIndex));
      }
    }

    if (hiddenCount > 0 && !showAllOlder) {
      const moreOpt = document.createElement("option");
      moreOpt.value = SHOW_MORE_VALUE;
      moreOpt.textContent = `Show ${hiddenCount} older…`;
      sessionSelectEl.appendChild(moreOpt);
    }

    sessionSelectEl.value = nextValue;
    sessionSelectEl.disabled = harnessFilter === "all"
      ? list.length <= 1
      : (filtered.length === 0 && !showAllTown);
  }

  async function fetchSessions() {
    if (!sessionSelectEl) return;
    const request = ++sessionListRequest;
    try {
      const res = await fetch("/api/sessions", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (request !== sessionListRequest) return;
      appState.sessions = Array.isArray(data.sessions) ? data.sessions : [];
      listedSessionId = data.currentSessionId ?? null;
      hasSessionList = true;
      renderSessions();
    } catch {
      // Non-fatal: bridge may still be connecting
    }
  }

  function selectSession(sessionId) {
    if (!sessionId) return;
    const selection = ++sessionSelection;
    pendingSessionId = sessionId;
    sessionListRequest++;
    stateRequest++;
    selectionQueue = selectionQueue.then(async () => {
      if (selection !== sessionSelection) return;
      try {
        const res = await fetch("/api/sessions/select", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId }),
        });
        if (selection === sessionSelection && res.ok) {
          listedSessionId = sessionId;
          fetchInitialState();
        }
      } catch {
        // SSE keeps the current view in sync.
      }
      if (selection !== sessionSelection) return;
      pendingSessionId = null;
      fetchSessions();
    });
  }

  async function sendReplayControl(payload) {
    const request = ++replayRequest;
    const revision = streamRevision;
    try {
      const res = await fetch("/api/replay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        const nextReplay = data && (data.replay || data.status);
        if (nextReplay && request === replayRequest && revision === streamRevision && !streamReady) {
          updateReplayControls(nextReplay);
          refreshChrome({ replay: nextReplay });
        }
      }
    } catch {
      // Ignore network hiccup
    }
  }

  if (harnessFilterEl) {
    harnessFilterEl.addEventListener("change", () => {
      harnessFilter = harnessFilterEl.value || "all";
      showAllOlder = false;
      try {
        globalThis.localStorage?.setItem("kirbyAgents.harnessFilter", harnessFilter);
      } catch {
        // Ignore storage errors
      }
      renderSessions();
      fetchSessions();
    });
  }

  if (sessionSelectEl) {
    sessionSelectEl.addEventListener("change", () => {
      if (sessionSelectEl.value === SHOW_MORE_VALUE) {
        showAllOlder = true;
        lastSessionRenderKey = "";
        renderSessions();
        return;
      }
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

  function applySnapshot(snap) {
    if (!snap || typeof snap !== "object") return;
    if (snap.sessionId !== undefined && snap.sessionId !== appState.sessionId) clearCalmDigest();
    appState.gotSnapshot = true;
    const prevSelected = roster.selectedAgentId;
    office.reset();

    if (snap.coordinator) {
      office.coordinator.setMeta(snap.coordinator);
    }

    const agents = Array.isArray(snap.agents) ? snap.agents : [];
    const nowMs = Date.now();
    let deliveringIdx = 0;
    for (const a of agents) {
      if (!a || !a.id) continue;
      const w = office.spawn(a.id, a.name, a.character);
      if (a.text) w.setText(a.text);
      w.setTask(a.task || a.name);
      w.setHistory(a.history || []);
      w.applyTelemetry(a);

      if (a.state === "working" || a.state === "spawning" || a.state === "recalled") {
        if (w.isWaitingForInput()) office.placeWaitingAtGateImmediately(w);
        else office.placeWorkingImmediately(w);
      } else if (a.state === "stalled") {
        office.placeStalledImmediately(w);
        if (w.isWaitingForInput()) w.syncGatePosition(true);
      } else if (a.state === "failed" || a.state === "failed_back" || a.state === "failed_idle") {
        office.placeFailedImmediately(w);
      } else if (a.state === "completed" && a.completedAt && (nowMs - Number(a.completedAt)) < 8000) {
        office.placeDeliveringImmediately(w, deliveringIdx++);
      } else if (a.state === "completed" || a.state === "resting" || a.state === "rest_walk" || a.state === "delivering" || a.state === "celebrating") {
        office.placeRestingImmediately(w);
      } else {
        office.placeWorkingImmediately(w);
      }
    }

    roster.setDeliverables(snap.deliverables || []);
    roster.setCollisions(snap.collisions || []);
    refreshChrome(snap);
    settleCalmDigest();
    roster.sync();

    if (prevSelected && office.get(prevSelected)) {
      roster.openDrawer(prevSelected, { moveFocus: false });
    } else if (prevSelected) {
      roster.closeDrawer(false);
    }
  }

  function clearCalmDigest() {
    pendingCalmCompletions = 0;
  }

  function settleCalmDigest() {
    if (!pendingCalmCompletions || getFocusPacing() !== "calm") return;
    const stillWorking = [...office.workers.values()].some(
      (worker) => ["spawning", "working", "recalled"].includes(worker.state) && !worker.isWaitingForInput()
    );
    if (stillWorking) return;
    const batch = pendingCalmCompletions;
    clearCalmDigest();
    const message = `${batch} output${batch === 1 ? "" : "s"} ready at Kirby's Desk`;
    chimes.play("complete");
    showToast("ok", `★ Crew finished — ${message}`);
    sendDesktopNotification("Kirby Agents — Crew Finished", message, "kirby-calm-digest");
  }

  function handleEvent(type, msg) {
    if (!msg || typeof msg !== "object") return;
    const evtType = type || msg.type;
    const now = performance.now();
    const focusPacing = getFocusPacing();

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
          if (!msg.historyOnly) w.recoverIfStalled();
          w.appendProgress(msg.text, now, { historyOnly: msg.historyOnly });
          if (!msg.historyOnly && msg.text && !w.bubble.text) w.setText(msg.text, now);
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
            if (appState.gotSnapshot && !appState.demo && msg.collisions.length > prevCollisions && focusPacing !== "quiet") {
              chimes.play("alert");
              sendDesktopNotification(
                "Kirby Agents — File Conflict",
                `${msg.collisions.length} active file conflict(s) detected`,
                "kirby-collision"
              );
            }
          }
          if (!prevNeedsApproval && w.needsApproval && appState.gotSnapshot && !appState.demo && focusPacing !== "quiet") {
            chimes.play("alert");
            const safePrompt = isPrivacyActive()
              ? "Waiting at Star Gate"
              : (w.approvalPrompt || "Waiting for approval");
            showToast("warn", `✋ ${w.displayName} waiting at Star Gate`, w.id);
            sendDesktopNotification("Kirby Agents — Waiting at Star Gate", `${w.displayName}: ${safePrompt}`, `kirby-approval-${w.id}`);
          }
          settleCalmDigest();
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
        if (msg.reason !== undefined) w.lastError = String(msg.reason || "");
        if (msg.summary || msg.text || msg.reason) {
          w.setText(msg.summary || msg.text || msg.reason, now);
        }

        if (msg.state === "completed") {
          w.needsApproval = false;
          w.onCompleted(now);
          if (appState.gotSnapshot && !appState.demo && focusPacing !== "quiet") {
            if (focusPacing === "all") {
              chimes.play("complete");
              showToast("ok", `${w.displayName} delivered to Kirby's Desk`, w.id);
            } else {
              pendingCalmCompletions += 1;
            }
          }
        } else if (msg.state === "recalled" || msg.state === "working") {
          w.needsApproval = false;
          if (w.state === "stalled") w.recoverIfStalled();
          else w.onRecalled();
        } else if (msg.state === "stalled") {
          w.onStalled();
          if (appState.gotSnapshot && !appState.demo && focusPacing === "all") {
            chimes.play("alert");
            showToast("warn", `${w.displayName} stalled — needs attention`, w.id);
            sendDesktopNotification("Kirby Agents — Agent Stalled", `${w.displayName} needs attention`, `kirby-stalled-${w.id}`);
          }
        } else if (msg.state === "failed") {
          w.needsApproval = false;
          w.onFailed(now);
          if (appState.gotSnapshot && !appState.demo && focusPacing !== "quiet") {
            chimes.play("alert");
            showToast("err", `${w.displayName} needs attention`, w.id);
            const safeErr = isPrivacyActive() ? "Task failed" : (w.lastError || "Task failed");
            sendDesktopNotification("Kirby Agents — Agent Failed", `${w.displayName}: ${safeErr}`, `kirby-failed-${w.id}`);
          }
        } else if (msg.state === "resting") {
          w.needsApproval = false;
          office.placeRestingImmediately(w);
        }
        settleCalmDigest();
        refreshChrome();
        roster.sync();
        break;
      }

      case "session": {
        if (msg.sessionId !== undefined && msg.sessionId !== appState.sessionId) clearCalmDigest();
        refreshChrome(msg);
        fetchSessions();
        break;
      }

      case "reset": {
        clearCalmDigest();
        office.reset();
        roster.setDeliverables([]);
        roster.setCollisions([]);
        roster.closeDrawer(false);
        roster.closeInbox(false);
        refreshChrome(msg);
        roster.sync();
        fetchSessions();
        break;
      }
    }
  }

  async function fetchInitialState() {
    if (streamReady) return;
    const request = ++stateRequest;
    const revision = streamRevision;
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (!res.ok) return;
      const state = await res.json();
      if (request === stateRequest && revision === streamRevision && !streamReady) applySnapshot(state);
    } catch {
      // SSE reconnect flow will notify if server is unreachable
    }
  }

  function connectSSE() {
    if (es) es.close();
    const connection = new EventSource("/events");
    es = connection;
    streamReady = false;

    connection.onopen = () => {
      if (es !== connection) return;
      retries = 0;
      if (offlineHintEl) offlineHintEl.classList.add("hidden");
    };

    connection.onerror = () => {
      if (es !== connection) return;
      streamReady = false;
      setConn("pill-err", "Disconnected");
      retries += 1;
      if (retries >= 4) {
        if (offlineHintEl) offlineHintEl.classList.remove("hidden");
        connection.close();
      }
    };

    function readEvent(type, ev) {
      if (es !== connection) return;
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      streamRevision++;
      if ((type || msg?.type) === "snapshot") streamReady = true;
      handleEvent(type, msg);
    }

    connection.onmessage = (ev) => readEvent(null, ev);
    for (const evtName of SSE_EVENT_TYPES) {
      connection.addEventListener(evtName, (ev) => readEvent(evtName, ev));
    }
  }

  if (reloadBtn) {
    reloadBtn.addEventListener("click", () => {
      retries = 0;
      if (offlineHintEl) offlineHintEl.classList.add("hidden");
      setConn("pill-warn", "Reconnecting…");
      connectSSE();
      fetchInitialState();
    });
  }

  return {
    fetchInitialState,
    fetchSessions,
    connectSSE,
    renderSessions,
    clearCalmDigest,
  };
}
