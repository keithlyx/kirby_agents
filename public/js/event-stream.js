/* Kirby Agents — REST API client (/api/state, /api/sessions, /api/replay),
   SSE connection manager, snapshot hydrator, and live event bus. */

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

  function applySnapshot(snap) {
    if (!snap || typeof snap !== "object") return;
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
            showToast("warn", `✋ ${w.name} waiting at Star Gate`, w.id);
            sendDesktopNotification("Kirby Agents — Waiting at Star Gate", `${w.name}: ${safePrompt}`, `kirby-approval-${w.id}`);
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
          if (appState.gotSnapshot && !appState.demo && focusPacing !== "quiet") {
            if (focusPacing === "all") {
              chimes.play("complete");
              showToast("ok", `${w.name} delivered to Kirby's Desk`, w.id);
            } else {
              // Calm Digest: stay quiet while crew is still working; chime once when whole active crew finishes
              pendingCalmCompletions += 1;
              const stillWorking = [...office.workers.values()].some(
                (other) => other.id !== w.id && ["spawning", "working", "recalled"].includes(other.state)
              );
              if (!stillWorking) {
                const batch = pendingCalmCompletions;
                pendingCalmCompletions = 0;
                chimes.play("complete");
                showToast("ok", `★ Crew finished — ${batch} output${batch === 1 ? "" : "s"} ready at Kirby's Desk`);
                sendDesktopNotification("Kirby Agents — Crew Finished", `${batch} output${batch === 1 ? "" : "s"} ready at Kirby's Desk`, "kirby-calm-digest");
              }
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
            showToast("warn", `${w.name} stalled — needs attention`, w.id);
            sendDesktopNotification("Kirby Agents — Agent Stalled", `${w.name} needs attention`, `kirby-stalled-${w.id}`);
          }
        } else if (msg.state === "failed") {
          w.needsApproval = false;
          w.onFailed(now);
          if (appState.gotSnapshot && !appState.demo && focusPacing !== "quiet") {
            chimes.play("alert");
            showToast("err", `${w.name} needs attention`, w.id);
            const safeErr = isPrivacyActive() ? "Task failed" : (w.lastError || "Task failed");
            sendDesktopNotification("Kirby Agents — Agent Failed", `${w.name}: ${safeErr}`, `kirby-failed-${w.id}`);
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

  return {
    fetchInitialState,
    fetchSessions,
    connectSSE,
  };
}
