/**
 * Canonical session state store + SSE event bus + stall watchdog
 * for Kirby Agents.
 *
 * Zero runtime dependencies. All adapters (Codex JSONL, Demo Swarm, Replay)
 * mutate state through this store so SSE clients and REST endpoints always
 * observe one consistent, deterministic view.
 */

import { createCastAllocator } from "./cast-allocator.mjs";
import {
  ACTIVITY_STATE_SET,
  FAILURE_STATES,
  HARNESS_NAME_SET,
  INACTIVE_STATES,
  MAX_FILES_TOUCHED,
  isValidServerTransition,
  normalizeTouchedPath,
} from "./lifecycle-spec.mjs";

/**
 * @typedef {"working" | "stalled" | "completed" | "resting" | "failed" | "failed_idle"} AgentServerState
 * @typedef {"idle" | "thinking" | "reading" | "editing" | "running" | "waiting" | "done" | "error"} AgentActivity
 * @typedef {"codex" | "antigravity" | "opencode" | "demo" | "replay"} AgentHarness
 * @typedef {{ input: number, output: number, cached: number, total: number, contextLimit: number, estimated?: boolean }} TokenStats
 * @typedef {{
 *   slot: number,
 *   tier: number,
 *   id: string,
 *   displayName: string,
 *   paletteId: string,
 *   badge: string,
 *   portraitUrl: string,
 *   sheetUrl: string,
 * }} CharacterAssignment
 * @typedef {{
 *   id: string,
 *   name: string,
 *   threadId: string | null,
 *   state: AgentServerState,
 *   activity: AgentActivity,
 *   harness: AgentHarness,
 *   text: string,
 *   task: string,
 *   history: string[],
 *   spawnedAt: number,
 *   lastActivityAt: number,
 *   completedAt: number | null,
 *   lastTool: string,
 *   lastError: string,
 *   sessionPath: string | null,
 *   resumeCommand: string,
 *   tokens: TokenStats,
 *   filesTouched: string[],
 *   character: CharacterAssignment | null,
 * }} SerializedAgent
 */

function emptyTokens(contextLimit = 128000) {
  return { input: 0, output: 0, cached: 0, total: 0, contextLimit, estimated: false };
}

function clampNonNeg(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
}

export function createSessionStore({
  castAllocator = createCastAllocator(),
  stallTimeoutMs = 300000,
  maxHistory = 200,
  outputThrottleMs = 450,
  maxText = 2400,
  maxDeliverables = 100,
} = {}) {
  const agents = new Map();
  const deliverables = [];
  const sseClients = new Set();
  const lastOutputPush = new Map();
  const lastTelemetryPush = new Map();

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
      activity: a.activity,
      harness: a.harness,
      text: a.text,
      task: a.task,
      history: [...a.history],
      spawnedAt: a.spawnedAt,
      lastActivityAt: a.lastActivityAt,
      completedAt: a.completedAt,
      lastTool: a.lastTool,
      lastError: a.lastError,
      sessionPath: a.sessionPath,
      resumeCommand: a.resumeCommand,
      tokens: { ...a.tokens },
      filesTouched: [...a.filesTouched],
      character: a.character ? { ...a.character } : null,
    };
  }

  function computeFileCollisions() {
    const owners = new Map();
    for (const a of agents.values()) {
      if (a.state !== "working" && a.state !== "stalled") continue;
      for (const file of a.filesTouched) {
        if (!owners.has(file)) owners.set(file, []);
        owners.get(file).push({ id: a.id, name: a.name });
      }
    }
    const collisions = [];
    for (const [file, list] of owners) {
      if (list.length >= 2) {
        collisions.push({
          file,
          agentIds: list.map((item) => item.id),
          agentNames: list.map((item) => item.name),
        });
      }
    }
    collisions.sort((a, b) => b.agentIds.length - a.agentIds.length || a.file.localeCompare(b.file));
    return collisions;
  }

  function getDeliverables() {
    return deliverables.map((d) => ({ ...d, files: [...d.files] }));
  }

  function recordDeliverable(a, status, summary = "", error = "") {
    const cleanSummary = String(summary || a.text || a.task || "").replace(/\r/g, "").trim();
    const entry = {
      id: `dlv-${a.id}-${Date.now()}-${deliverables.length + 1}`,
      agentId: a.id,
      agentName: a.name,
      character: a.character ? { ...a.character } : null,
      harness: a.harness,
      status,
      task: a.task,
      summary: cleanSummary.slice(0, 600),
      error: error ? String(error).slice(0, 320) : "",
      files: [...a.filesTouched].slice(-12),
      tokensTotal: a.tokens.total,
      durationMs: Math.max(0, (a.completedAt || Date.now()) - a.spawnedAt),
      completedAt: a.completedAt || Date.now(),
      resumeCommand: a.resumeCommand || "",
    };
    const existingIdx = deliverables.findIndex((d) => d.agentId === a.id && d.status === status && d.completedAt === entry.completedAt);
    if (existingIdx >= 0) return;
    // Keep most recent deliverable per agent+status transition at top
    deliverables.unshift(entry);
    if (deliverables.length > maxDeliverables) {
      deliverables.length = maxDeliverables;
    }
    broadcast("deliverable", { deliverable: { ...entry, files: [...entry.files] } });
  }

  function getSnapshot() {
    return {
      agents: [...agents.values()].map(serializeAgent),
      deliverables: getDeliverables(),
      collisions: computeFileCollisions(),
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
    activity = "thinking",
    harness = "codex",
    text = "Starting work...",
    lastTool = "",
    sessionPath = null,
    resumeCommand = "",
    tokens = null,
    filesTouched = [],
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
    const safeActivity = ACTIVITY_STATE_SET.has(activity) ? activity : "thinking";
    const safeHarness = HARNESS_NAME_SET.has(harness) ? harness : "codex";
    const normFiles = [];
    if (Array.isArray(filesTouched)) {
      for (const f of filesTouched) {
        const nf = normalizeTouchedPath(f);
        if (nf && !normFiles.includes(nf) && normFiles.length < MAX_FILES_TOUCHED) {
          normFiles.push(nf);
        }
      }
    }
    const baseTokens = emptyTokens(tokens?.contextLimit || 128000);
    if (tokens && typeof tokens === "object") {
      baseTokens.input = clampNonNeg(tokens.input);
      baseTokens.output = clampNonNeg(tokens.output);
      baseTokens.cached = clampNonNeg(tokens.cached);
      baseTokens.total = clampNonNeg(tokens.total || (baseTokens.input + baseTokens.output));
      baseTokens.estimated = Boolean(tokens.estimated);
    }

    const agent = {
      id,
      name: cleanName,
      threadId: threadId ?? null,
      state,
      activity: safeActivity,
      harness: safeHarness,
      text: cleanText.length > maxText ? cleanText.slice(-maxText) : cleanText,
      task: cleanTask,
      history: [],
      spawnedAt: Number.isFinite(spawnedAt) ? spawnedAt : now,
      lastActivityAt: Number.isFinite(lastActivityAt) ? lastActivityAt : now,
      completedAt: null,
      lastHistoryAt: 0,
      lastHistorySource: "",
      lastTool: String(lastTool || "").trim().slice(0, 140),
      lastError: "",
      sessionPath: sessionPath ? String(sessionPath) : null,
      resumeCommand: String(resumeCommand || "").trim().slice(0, 260),
      tokens: baseTokens,
      filesTouched: normFiles,
      character,
    };

    agents.set(id, agent);
    broadcast("spawn", {
      id: agent.id,
      name: agent.name,
      threadId: agent.threadId,
      state: agent.state,
      activity: agent.activity,
      harness: agent.harness,
      text: agent.text,
      task: agent.task,
      lastTool: agent.lastTool,
      sessionPath: agent.sessionPath,
      resumeCommand: agent.resumeCommand,
      tokens: { ...agent.tokens },
      filesTouched: [...agent.filesTouched],
      spawnedAt: agent.spawnedAt,
      lastActivityAt: agent.lastActivityAt,
      character: { ...character },
    });
    return agent;
  }

  function updateAgentTelemetry(id, patch = {}, { forceBroadcast = false, now = Date.now() } = {}) {
    const a = agents.get(id);
    if (!a || !patch || typeof patch !== "object") return false;
    let changed = false;

    if (patch.activity && ACTIVITY_STATE_SET.has(patch.activity) && patch.activity !== a.activity) {
      a.activity = patch.activity;
      changed = true;
    }
    if (patch.harness && HARNESS_NAME_SET.has(patch.harness) && patch.harness !== a.harness) {
      a.harness = patch.harness;
      changed = true;
    }
    if (patch.lastTool !== undefined) {
      const nextTool = String(patch.lastTool || "").replace(/\r|\n/g, " ").trim().slice(0, 140);
      if (nextTool && nextTool !== a.lastTool) {
        a.lastTool = nextTool;
        changed = true;
      }
    }
    if (patch.sessionPath && patch.sessionPath !== a.sessionPath) {
      a.sessionPath = String(patch.sessionPath);
      changed = true;
    }
    if (patch.resumeCommand && patch.resumeCommand !== a.resumeCommand) {
      a.resumeCommand = String(patch.resumeCommand).trim().slice(0, 260);
      changed = true;
    }
    if (patch.tokens && typeof patch.tokens === "object") {
      const t = patch.tokens;
      if (Number.isFinite(Number(t.contextLimit)) && Number(t.contextLimit) > 0) {
        a.tokens.contextLimit = Math.round(Number(t.contextLimit));
        changed = true;
      }
      if (t.mode === "add") {
        const di = clampNonNeg(t.input);
        const do_ = clampNonNeg(t.output);
        const dc = clampNonNeg(t.cached);
        if (di || do_ || dc) {
          a.tokens.input += di;
          a.tokens.output += do_;
          a.tokens.cached += dc;
          a.tokens.total = a.tokens.input + a.tokens.output;
          changed = true;
        }
      } else {
        const nextIn = t.input !== undefined ? clampNonNeg(t.input) : a.tokens.input;
        const nextOut = t.output !== undefined ? clampNonNeg(t.output) : a.tokens.output;
        const nextCached = t.cached !== undefined ? clampNonNeg(t.cached) : a.tokens.cached;
        const nextTotal = t.total !== undefined
          ? clampNonNeg(t.total)
          : nextIn + nextOut;
        if (
          nextIn !== a.tokens.input
          || nextOut !== a.tokens.output
          || nextCached !== a.tokens.cached
          || nextTotal !== a.tokens.total
        ) {
          a.tokens.input = nextIn;
          a.tokens.output = nextOut;
          a.tokens.cached = nextCached;
          a.tokens.total = Math.max(nextTotal, nextIn + nextOut);
          changed = true;
        }
      }
      if (t.estimated !== undefined) {
        a.tokens.estimated = Boolean(t.estimated);
      }
    }
    let filesChanged = false;
    if (Array.isArray(patch.files) && patch.files.length > 0) {
      for (const rawFile of patch.files) {
        const nf = normalizeTouchedPath(rawFile);
        if (!nf) continue;
        if (!a.filesTouched.includes(nf)) {
          a.filesTouched.push(nf);
          if (a.filesTouched.length > MAX_FILES_TOUCHED) {
            a.filesTouched.splice(0, a.filesTouched.length - MAX_FILES_TOUCHED);
          }
          filesChanged = true;
          changed = true;
        }
      }
    }

    if (!changed) return false;
    a.lastActivityAt = now;

    const lastPush = lastTelemetryPush.get(a.id) ?? -Infinity;
    if (forceBroadcast || filesChanged || now - lastPush >= 250) {
      lastTelemetryPush.set(a.id, now);
      broadcast("telemetry", {
        id: a.id,
        activity: a.activity,
        harness: a.harness,
        lastTool: a.lastTool,
        sessionPath: a.sessionPath,
        resumeCommand: a.resumeCommand,
        tokens: { ...a.tokens },
        filesTouched: [...a.filesTouched],
        collisions: filesChanged ? computeFileCollisions() : undefined,
      });
    }
    return true;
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
      a.activity = "done";
      a.completedAt = Date.now();
      a.lastActivityAt = a.completedAt;
      broadcast("state", {
        id: a.id,
        state: "completed",
        activity: "done",
        completedAt: a.completedAt,
        summary: a.text,
      });
      recordDeliverable(a, "completed", summary || a.text, "");
      return true;
    }
    return false;
  }

  function failAgent(id, reason = "") {
    const a = agents.get(id);
    if (!a || FAILURE_STATES.has(a.state)) return false;

    const cleanReason = String(reason || "").trim();
    if (cleanReason) {
      a.lastError = cleanReason.slice(0, 320);
      pushAgentText(id, `Task failed: ${cleanReason}`, { suppressRecovery: true });
    }
    a.state = "failed";
    a.activity = "error";
    a.completedAt = Date.now();
    a.lastActivityAt = a.completedAt;

    const event = { id: a.id, state: "failed", activity: "error", completedAt: a.completedAt };
    if (cleanReason) event.reason = cleanReason;
    broadcast("state", event);
    recordDeliverable(a, "failed", a.text, cleanReason || "Task failed");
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
    a.activity = "thinking";
    a.completedAt = null;
    a.lastActivityAt = Date.now();
    broadcast("state", { id: a.id, state: "recalled", activity: "thinking" });
    return true;
  }

  function setAgentState(id, state, extra = {}) {
    const a = agents.get(id);
    if (!a) return false;
    if (!isValidServerTransition(a.state, state)) {
      return false;
    }
    a.state = state;
    if (extra.activity && ACTIVITY_STATE_SET.has(extra.activity)) {
      a.activity = extra.activity;
    } else if (state === "stalled") {
      a.activity = "waiting";
    } else if (state === "completed" || state === "resting") {
      a.activity = "done";
    } else if (FAILURE_STATES.has(state)) {
      a.activity = "error";
    }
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
    broadcast("state", {
      id: a.id,
      state,
      activity: a.activity,
      ...(extra.reason ? { reason: extra.reason } : {}),
    });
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
        a.activity = "waiting";
        stalledIds.push(a.id);
        broadcast("state", {
          id: a.id,
          state: "stalled",
          activity: "waiting",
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
    deliverables.length = 0;
    lastOutputPush.clear();
    lastTelemetryPush.clear();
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
    getDeliverables,
    getFileCollisions: computeFileCollisions,
    getAgent,
    findAgentByThreadId,
    spawnAgent,
    updateTask,
    updateAgentTelemetry,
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
