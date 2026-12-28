/**
 * Canonical session state store + SSE event bus + stall watchdog
 * for Dreamland Office.
 *
 * Zero runtime dependencies. All adapters (Codex JSONL, Demo Swarm, Replay)
 * mutate state through this store so SSE clients and REST endpoints always
 * observe one consistent, deterministic view.
 */

import { createCastAllocator } from "./cast-allocator.mjs";

const FAILURE_STATES = new Set(["failed", "failed_idle"]);
const INACTIVE_STATES = new Set(["resting", "failed", "failed_idle"]);

export function createSessionStore({
  castAllocator = createCastAllocator(),
  stallTimeoutMs = 300000,
  maxHistory = 200,
  outputThrottleMs = 450,
  maxText = 2400,
} = {}) {
  const agents = new Map();
  const sseClients = new Set();
  const lastOutputPush = new Map();

  let sessionId = null;
  let sessionActive = false;
  let sessionLabel = "";
  let demo = false;
  let replay = null;
  let seq = 0;

  function serializeAgent(a) {
    return {
      id: a.id,
      name: a.name,
      threadId: a.threadId,
      state: a.state,
      text: a.text,
      task: a.task,
      history: [...a.history],
      spawnedAt: a.spawnedAt,
      lastActivityAt: a.lastActivityAt,
      character: a.character ? { ...a.character } : null,
    };
  }

  function getSnapshot() {
    return {
      agents: [...agents.values()].map(serializeAgent),
      coordinator: castAllocator.getCoordinator(),
      sessionId,
      sessionActive,
      sessionLabel,
      demo,
      replay: replay ? { ...replay } : null,
    };
  }

  function broadcast(type, data = {}) {
    const payload = { type, ...data, seq: ++seq };
    const msg = `data: ${JSON.stringify(payload)}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(msg);
      } catch {
        sseClients.delete(res);
      }
    }
    return payload;
  }

  function addSseClient(res) {
    sseClients.add(res);
    const snap = { type: "snapshot", ...getSnapshot(), seq };
    try {
      res.write(`data: ${JSON.stringify(snap)}\n\n`);
    } catch {
      sseClients.delete(res);
    }
    return () => {
      sseClients.delete(res);
    };
  }

  function removeSseClient(res) {
    sseClients.delete(res);
  }

  function closeAllSseClients() {
    for (const res of sseClients) {
      try {
        res.end();
      } catch {
        /* ignore */
      }
    }
    sseClients.clear();
  }

  function getAgent(id) {
    return agents.get(id) || null;
  }

  function findAgentByThreadId(threadId) {
    if (!threadId) return null;
    for (const a of agents.values()) {
      if (a.threadId === threadId) return a;
    }
    return null;
  }

  function spawnAgent({
    id,
    name,
    threadId = null,
    task = "",
    state = "working",
    text = "Starting work...",
    spawnedAt,
    lastActivityAt,
  } = {}) {
    if (!id) throw new Error("spawnAgent requires an agent id");
    const existing = agents.get(id);
    if (existing) return existing;

    const now = Date.now();
    const character = castAllocator.assign(id);
    const cleanName = String(name || id).trim() || id;
    const cleanTask = String(task || cleanName).trim() || cleanName;
    const cleanText = String(text || "Starting work...").replace(/\r/g, "").trim() || "Starting work...";

    const agent = {
      id,
      name: cleanName,
      threadId: threadId ?? null,
      state,
      text: cleanText.length > maxText ? cleanText.slice(-maxText) : cleanText,
      task: cleanTask,
      history: [],
      spawnedAt: Number.isFinite(spawnedAt) ? spawnedAt : now,
      lastActivityAt: Number.isFinite(lastActivityAt) ? lastActivityAt : now,
      lastHistoryAt: 0,
      lastHistorySource: "",
      character,
    };

    agents.set(id, agent);
    broadcast("spawn", {
      id: agent.id,
      name: agent.name,
      threadId: agent.threadId,
      state: agent.state,
      text: agent.text,
      task: agent.task,
      spawnedAt: agent.spawnedAt,
      lastActivityAt: agent.lastActivityAt,
      character: { ...character },
    });
    return agent;
  }

  function updateTask(id, task) {
    const a = agents.get(id);
    if (!a) return false;
    const cleanTask = String(task || "").replace(/\r/g, "").trim();
    if (!cleanTask || cleanTask === a.task) return false;
    a.task = cleanTask;
    a.lastActivityAt = Date.now();
    broadcast("task", { id: a.id, task: a.task });
    return true;
  }

  function pushAgentText(id, text, meta = {}) {
    const a = agents.get(id);
    if (!a || text == null) return false;
    const cleaned = String(text).replace(/\r/g, "").trim();
    if (!cleaned) return false;

    const now = Number.isFinite(meta.now) ? meta.now : Date.now();
    const recordAt = Number.isFinite(meta.at) ? meta.at : now;
    const source = String(meta.source || "");

    // Upstream cross-channel duplicate suppression:
    // Codex writes the same assistant message to both response_item and agent_message
    // within <= 1000ms, and echoes the final message on task_complete.
    const sameAsLast = a.history.at(-1) === cleaned;
    const crossChannelTwin = sameAsLast
      && Boolean(source)
      && Boolean(a.lastHistorySource)
      && source !== a.lastHistorySource
      && Math.abs(recordAt - (a.lastHistoryAt || 0)) <= 1000;

    if ((source === "task_complete" && sameAsLast) || crossChannelTwin) {
      return false;
    }

    a.history.push(cleaned);
    if (a.history.length > maxHistory) {
      a.history.splice(0, a.history.length - maxHistory);
    }
    a.lastHistoryAt = recordAt;
    a.lastHistorySource = source;
    a.lastActivityAt = now;

    if (a.state === "stalled" && !meta.suppressRecovery) {
      a.state = "working";
      broadcast("state", { id: a.id, state: "working", recovered: true });
    }

    broadcast("progress", { id: a.id, text: cleaned });

    const displayText = cleaned.length > maxText ? cleaned.slice(-maxText) : cleaned;
    const prev = a.text;
    a.text = displayText;

    const lastPush = lastOutputPush.get(a.id) ?? -Infinity;
    if (now - lastPush >= outputThrottleMs && displayText !== prev) {
      lastOutputPush.set(a.id, now);
      broadcast("output", { id: a.id, text: displayText });
    }

    return true;
  }

  function completeAgent(id, summary = "", at = undefined) {
    const a = agents.get(id);
    if (!a) return false;
    // A late task_complete must never revive or override a failed agent.
    if (FAILURE_STATES.has(a.state)) return false;

    if (summary) {
      pushAgentText(id, summary, { at, source: "task_complete", suppressRecovery: true });
    }

    if (a.state !== "resting" && a.state !== "completed") {
      a.state = "completed";
      a.lastActivityAt = Date.now();
      broadcast("state", { id: a.id, state: "completed", summary: a.text });
      return true;
    }
    return false;
  }

  function failAgent(id, reason = "") {
    const a = agents.get(id);
    if (!a || FAILURE_STATES.has(a.state)) return false;

    const cleanReason = String(reason || "").trim();
    if (cleanReason) {
      pushAgentText(id, `Task failed: ${cleanReason}`, { suppressRecovery: true });
    }
    a.state = "failed";
    a.lastActivityAt = Date.now();

    const event = { id: a.id, state: "failed" };
    if (cleanReason) event.reason = cleanReason;
    broadcast("state", event);
    return true;
  }

  function failAllActive(reason = "") {
    for (const a of agents.values()) {
      if (!INACTIVE_STATES.has(a.state)) {
        failAgent(a.id, reason);
      }
    }
  }

  function recallAgent(id) {
    const a = agents.get(id);
    if (!a) return false;
    a.state = "working";
    a.lastActivityAt = Date.now();
    broadcast("state", { id: a.id, state: "recalled" });
    return true;
  }

  function setAgentState(id, state, extra = {}) {
    const a = agents.get(id);
    if (!a) return false;
    if (state === "working" && FAILURE_STATES.has(a.state)) return false;
    a.state = state;
    if (extra.text) {
      const cleaned = String(extra.text).replace(/\r/g, "").trim();
      if (cleaned) {
        a.text = cleaned.length > maxText ? cleaned.slice(-maxText) : cleaned;
      }
    }
    if (Number.isFinite(extra.lastActivityAt)) {
      a.lastActivityAt = extra.lastActivityAt;
    } else {
      a.lastActivityAt = Date.now();
    }
    broadcast("state", { id: a.id, state, ...(extra.reason ? { reason: extra.reason } : {}) });
    return true;
  }

  function checkStalls(nowMs = Date.now()) {
    const stalledIds = [];
    if (!Number.isFinite(stallTimeoutMs) || stallTimeoutMs <= 0) {
      return stalledIds;
    }
    for (const a of agents.values()) {
      if (a.state === "working" && nowMs - a.lastActivityAt >= stallTimeoutMs) {
        a.state = "stalled";
        stalledIds.push(a.id);
        broadcast("state", {
          id: a.id,
          state: "stalled",
          stalledForMs: nowMs - a.lastActivityAt,
        });
      }
    }
    return stalledIds;
  }

  function setSessionMeta(meta = {}) {
    if ("sessionId" in meta) sessionId = meta.sessionId ?? null;
    if ("sessionLabel" in meta) sessionLabel = String(meta.sessionLabel ?? "");
    if ("sessionActive" in meta) sessionActive = Boolean(meta.sessionActive);
    if ("demo" in meta) demo = Boolean(meta.demo);
    if ("replay" in meta) replay = meta.replay ? { ...meta.replay } : null;

    broadcast("session", {
      sessionId,
      active: sessionActive,
      sessionActive,
      sessionLabel,
      demo,
      replay: replay ? { ...replay } : null,
    });
  }

  function resetSession(meta = {}) {
    agents.clear();
    lastOutputPush.clear();
    castAllocator.reset();

    if ("sessionId" in meta) sessionId = meta.sessionId ?? null;
    if ("sessionLabel" in meta) sessionLabel = String(meta.sessionLabel ?? "");
    if ("sessionActive" in meta) sessionActive = Boolean(meta.sessionActive);
    if ("demo" in meta) demo = Boolean(meta.demo);
    if ("replay" in meta) replay = meta.replay ? { ...meta.replay } : null;

    broadcast("reset", {
      sessionId,
      sessionLabel,
      sessionActive,
      demo,
      replay: replay ? { ...replay } : null,
      coordinator: castAllocator.getCoordinator(),
    });
  }

  return {
    agents,
    sseClients,
    get seq() {
      return seq;
    },
    addSseClient,
    removeSseClient,
    closeAllSseClients,
    broadcast,
    getSnapshot,
    getAgent,
    findAgentByThreadId,
    spawnAgent,
    updateTask,
    pushAgentText,
    completeAgent,
    failAgent,
    failAllActive,
    recallAgent,
    setAgentState,
    checkStalls,
    setSessionMeta,
    resetSession,
  };
}
