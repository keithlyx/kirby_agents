/**
 * Canonical session state store + SSE event bus + stall watchdog
 * for Kirby Agents.
 *
 * Zero runtime dependencies. All adapters (Codex JSONL, Demo Swarm, Replay)
 * mutate state through this store so SSE clients and REST endpoints always
 * observe one consistent, deterministic view.
 */

import { createCastAllocator } from "./cast-allocator.mjs";
import { createEditLockRegistry } from "./edit-locks.mjs";
import {
  ACTIVITY_STATE_SET,
  FAILURE_STATES,
  HARNESS_NAME_SET,
  INACTIVE_STATES,
  PARCEL_KIND_SET,
  WORK_MODE_SET,
  classifyWorkProfile,
  extractArtifactLinks,
  isValidServerTransition,
} from "./lifecycle-spec.mjs";
import {
  appendUniqueNormalizedPaths,
  applyTelemetryPatch,
  clampNonNeg,
  computeRawFileCollisions,
  createStoreSerializers,
  emptyTokens,
  mergeArtifactLinks,
  normalizeModel,
  rememberFileHistory,
  serializeReplayMeta,
} from "./store-helpers.mjs";

/**
 * @typedef {"working" | "stalled" | "completed" | "resting" | "failed" | "failed_idle"} AgentServerState
 * @typedef {"idle" | "thinking" | "reading" | "editing" | "running" | "waiting" | "done" | "error"} AgentActivity
 * @typedef {"codex" | "antigravity" | "opencode" | "claude-code" | "gemini-cli" | "hook" | "demo" | "replay"} AgentHarness
 * @typedef {"swe" | "knowledge"} AgentWorkMode
 * @typedef {"code" | "doc" | "sheet" | "deck" | "mail" | "research"} ParcelKind
 * @typedef {{ url: string, label: string, kind: string }} ArtifactLink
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
 *   model: string | null,
 *   workMode: AgentWorkMode,
 *   parcelKind: ParcelKind,
 *   sourceApp: string,
 *   links: ArtifactLink[],
 *   project: string,
 *   needsApproval: boolean,
 *   approvalPrompt: string,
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
 *   editingFiles: string[],
 *   character: CharacterAssignment | null,
 * }} SerializedAgent
 */

export function createSessionStore({
  castAllocator = createCastAllocator(),
  stallTimeoutMs = 300000,
  maxHistory = 200,
  outputThrottleMs = 450,
  maxText = 2400,
  maxDeliverables = 100,
  redact = false,
  onAlert = null,
} = {}) {
  const agents = new Map();
  const deliverables = [];
  const sseClients = new Set();
  const lastOutputPush = new Map();
  const lastTelemetryPush = new Map();
  const seenCollisionKeys = new Set();

  let sessionId = null;
  let sessionActive = false;
  let sessionLabel = "";
  let demo = false;
  let replay = null;
  let seq = 0;

  const {
    maybeText,
    maybePath,
    maybeLinks,
    maybeTool,
    serializeAgent,
    serializeDeliverable,
  } = createStoreSerializers(redact);

  function emitAlert(type, agent, detail = "") {
    if (demo || typeof onAlert !== "function") return;
    try {
      const safeDetail = redact ? "" : String(detail || "");
      onAlert({ type, agent: redact ? serializeAgent(agent) : agent, detail: safeDetail });
    } catch {
      /* alert callback errors must never break state mutations */
    }
  }

  function computeFileCollisions() {
    return computeRawFileCollisions(agents).map((c) => ({
      ...c,
      file: maybePath(c.file),
      agentNames: c.agentNames.map((name) => maybeText(name)),
    }));
  }

  const editLocks = createEditLockRegistry({ agents, maybePath, maybeText, updateAgentTelemetry });
  const { checkFileLock, beginEditLock, releaseEditLock } = editLocks;

  function getDeliverables() {
    return deliverables.map(serializeDeliverable);
  }

  function recordDeliverable(a, status, summary = "", error = "") {
    const cleanSummary = String(summary || a.text || a.task || "").replace(/\r/g, "").trim();
    const dlvLinks = mergeArtifactLinks(a.links || [], extractArtifactLinks(cleanSummary));
    const inferred = classifyWorkProfile({
      toolName: a.lastTool,
      files: a.filesTouched,
      task: a.task,
      text: cleanSummary,
      links: dlvLinks,
    });
    const entry = {
      id: `dlv-${a.id}-${Date.now()}-${deliverables.length + 1}`,
      agentId: a.id,
      agentName: a.name,
      character: a.character ? { ...a.character } : null,
      harness: a.harness,
      workMode: a.workMode || inferred.workMode,
      parcelKind: a.parcelKind || inferred.parcelKind,
      sourceApp: a.sourceApp || inferred.sourceApp,
      links: dlvLinks,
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
    broadcast("deliverable", { deliverable: serializeDeliverable(entry) });
  }

  function getSnapshot() {
    return {
      agents: [...agents.values()].map(serializeAgent),
      deliverables: getDeliverables(),
      collisions: computeFileCollisions(),
      coordinator: castAllocator.getCoordinator(),
      sessionId,
      sessionActive,
      sessionLabel: maybeText(sessionLabel),
      demo,
      redact: Boolean(redact),
      replay: serializeReplayMeta(replay, { redact }),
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

  function findAgentByThreadId(threadId, harness) {
    if (!threadId) return null;
    for (const a of agents.values()) {
      if (a.threadId === threadId && (!harness || a.harness === harness)) return a;
    }
    return null;
  }

  function spawnAgent({
    id = undefined,
    name = undefined,
    threadId = null,
    task = "",
    state = "working",
    activity = "thinking",
    harness = "codex",
    model = null,
    workMode = "",
    parcelKind = "",
    sourceApp = "",
    links = [],
    project = "",
    workspaceRoot = "",
    needsApproval = false,
    approvalPrompt = "",
    text = "Starting work...",
    lastTool = "",
    sessionPath = null,
    resumeCommand = "",
    tokens = null,
    filesTouched = [],
    editingFiles = [],
    spawnedAt = undefined,
    lastActivityAt = undefined,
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
    if (Array.isArray(filesTouched)) appendUniqueNormalizedPaths(normFiles, filesTouched);
    const normEditing = [];
    if (Array.isArray(editingFiles)) {
      appendUniqueNormalizedPaths(normEditing, editingFiles);
      appendUniqueNormalizedPaths(normFiles, normEditing);
    }
    const baseTokens = emptyTokens(tokens?.contextLimit || 128000);
    if (tokens && typeof tokens === "object") {
      baseTokens.input = clampNonNeg(tokens.input);
      baseTokens.output = clampNonNeg(tokens.output);
      baseTokens.cached = clampNonNeg(tokens.cached);
      baseTokens.total = clampNonNeg(tokens.total || (baseTokens.input + baseTokens.output));
      baseTokens.estimated = Boolean(tokens.estimated);
    }

    const normLinks = mergeArtifactLinks([], extractArtifactLinks([links, cleanTask, cleanText]));
    const cleanTool = String(lastTool || "").trim().slice(0, 140);
    const inferredProfile = classifyWorkProfile({
      toolName: cleanTool,
      files: normFiles,
      task: cleanTask,
      text: cleanText,
      links: normLinks,
    });
    const safeWorkMode = WORK_MODE_SET.has(workMode) ? workMode : inferredProfile.workMode;
    const safeParcelKind = PARCEL_KIND_SET.has(parcelKind) ? parcelKind : inferredProfile.parcelKind;
    const safeSourceApp = String(sourceApp || inferredProfile.sourceApp || "").trim().slice(0, 32);

    const agent = {
      id,
      name: cleanName,
      threadId: threadId ?? null,
      state,
      activity: safeActivity,
      harness: safeHarness,
      model: normalizeModel(model),
      workMode: safeWorkMode,
      parcelKind: safeParcelKind,
      sourceApp: safeSourceApp,
      links: normLinks,
      project: String(project || "").trim().slice(0, 80),
      workspaceRoot: String(workspaceRoot || ""),
      needsApproval: Boolean(needsApproval),
      approvalPrompt: String(approvalPrompt || "").trim().slice(0, 220),
      text: cleanText.length > maxText ? cleanText.slice(-maxText) : cleanText,
      task: cleanTask,
      history: [],
      spawnedAt: Number.isFinite(spawnedAt) ? spawnedAt : now,
      lastActivityAt: Number.isFinite(lastActivityAt) ? lastActivityAt : now,
      completedAt: null,
      lastHistoryAt: 0,
      lastHistorySource: "",
      lastTool: cleanTool,
      lastError: "",
      sessionPath: sessionPath ? String(sessionPath) : null,
      resumeCommand: String(resumeCommand || "").trim().slice(0, 260),
      tokens: baseTokens,
      filesTouched: normFiles,
      editingFiles: normEditing,
      character,
    };
    rememberFileHistory(agent, [
      ...(Array.isArray(filesTouched) ? filesTouched : []),
      ...(Array.isArray(editingFiles) ? editingFiles : []),
    ], agent.workspaceRoot);

    agents.set(id, agent);
    const { history: _h, completedAt: _c, lastError: _e, ...spawnPayload } = serializeAgent(agent);
    broadcast("spawn", spawnPayload);
    return agent;
  }

  function updateAgentTelemetry(id, patch = {}, { forceBroadcast = false, now = Date.now(), touchActivity = true } = {}) {
    const a = agents.get(id);
    if (!a || !patch || typeof patch !== "object") return false;
    const previousModel = a.model;
    const { changed, approvalRose, filesChanged, linksChanged } = applyTelemetryPatch(a, patch);

    if (!changed) return false;
    if (touchActivity) a.lastActivityAt = now;

    if (approvalRose) {
      emitAlert("needs_approval", a, a.approvalPrompt || "Approval requested");
    }

    let publicCollisions;
    if (filesChanged) {
      const rawCollisions = computeRawFileCollisions(agents);
      for (const c of rawCollisions) {
        const key = `${c.file}:${[...c.agentIds].sort().join(",")}`;
        if (!seenCollisionKeys.has(key)) {
          seenCollisionKeys.add(key);
          emitAlert("collision", a, `${maybePath(c.file)} (${c.agentNames.join(", ")})`);
        }
      }
      publicCollisions = rawCollisions.map((c) => ({ ...c, file: maybePath(c.file), agentNames: c.agentNames.map((name) => maybeText(name)) }));
    }

    const lastPush = lastTelemetryPush.get(a.id) ?? -Infinity;
    if (forceBroadcast || previousModel !== a.model || filesChanged || linksChanged || approvalRose || now - lastPush >= 250) {
      lastTelemetryPush.set(a.id, now);
      broadcast("telemetry", {
        id: a.id,
        activity: a.activity,
        harness: a.harness,
        model: redact ? null : a.model,
        workMode: a.workMode,
        parcelKind: a.parcelKind,
        sourceApp: maybeText(a.sourceApp),
        links: maybeLinks(a.links),
        project: maybeText(a.project),
        needsApproval: a.needsApproval,
        approvalPrompt: maybeText(a.approvalPrompt),
        lastTool: maybeTool(a.lastTool),
        sessionPath: redact ? null : a.sessionPath,
        resumeCommand: redact ? "" : a.resumeCommand,
        tokens: { ...a.tokens },
        filesTouched: a.filesTouched.map(maybePath),
        editingFiles: a.editingFiles.map(maybePath),
        collisions: publicCollisions,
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
    broadcast("task", { id: a.id, task: maybeText(a.task) });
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
    if (!meta.historyOnly) a.lastActivityAt = now;

    const textLinks = extractArtifactLinks(cleaned);
    if (textLinks.length > 0) {
      const merged = mergeArtifactLinks(a.links || [], textLinks);
      if (merged.length !== (a.links || []).length || merged.some((l, i) => l.url !== a.links[i]?.url)) {
        a.links = merged;
        const inferred = classifyWorkProfile({
          toolName: a.lastTool,
          files: a.filesTouched,
          task: a.task,
          text: cleaned,
          links: a.links,
        });
        a.workMode = inferred.workMode;
        a.parcelKind = inferred.parcelKind;
        if (inferred.sourceApp) a.sourceApp = inferred.sourceApp;
        broadcast("telemetry", {
          id: a.id,
          workMode: a.workMode,
          parcelKind: a.parcelKind,
          sourceApp: maybeText(a.sourceApp),
          links: maybeLinks(a.links),
        });
      }
    }

    if (meta.historyOnly) {
      broadcast("progress", { id: a.id, text: maybeText(cleaned), historyOnly: true });
      return true;
    }

    if (a.state === "stalled" && !meta.suppressRecovery) {
      a.state = "working";
      broadcast("state", { id: a.id, state: "working", recovered: true });
    }

    broadcast("progress", { id: a.id, text: maybeText(cleaned) });

    const displayText = cleaned.length > maxText ? cleaned.slice(-maxText) : cleaned;
    const prev = a.text;
    a.text = displayText;

    const lastPush = lastOutputPush.get(a.id) ?? -Infinity;
    if (now - lastPush >= outputThrottleMs && displayText !== prev) {
      lastOutputPush.set(a.id, now);
      broadcast("output", { id: a.id, text: maybeText(displayText) });
    }

    return true;
  }

  function completeAgent(id, summary = "", at = undefined) {
    const a = agents.get(id);
    if (!a) return false;
    // A late task_complete must never revive or override a failed agent.
    if (FAILURE_STATES.has(a.state)) return false;
    editLocks.discardAgent(id);

    if (summary) {
      pushAgentText(id, summary, { at, source: "task_complete", suppressRecovery: true });
    }

    if (a.state !== "resting" && a.state !== "completed") {
      a.state = "completed";
      a.activity = "done";
      a.needsApproval = false;
      a.approvalPrompt = "";
      a.editingFiles = [];
      a.completedAt = Date.now();
      a.lastActivityAt = a.completedAt;
      broadcast("state", {
        id: a.id,
        state: "completed",
        activity: "done",
        completedAt: a.completedAt,
        summary: maybeText(a.text),
      });
      recordDeliverable(a, "completed", summary || a.text, "");
      return true;
    }
    return false;
  }

  function failAgent(id, reason = "") {
    const a = agents.get(id);
    if (!a || FAILURE_STATES.has(a.state)) return false;
    editLocks.discardAgent(id);

    const cleanReason = String(reason || "").trim();
    if (cleanReason) {
      a.lastError = cleanReason.slice(0, 320);
      pushAgentText(id, `Task failed: ${cleanReason}`, { suppressRecovery: true });
    }
    a.state = "failed";
    a.activity = "error";
    a.needsApproval = false;
    a.approvalPrompt = "";
    a.editingFiles = [];
    a.completedAt = Date.now();
    a.lastActivityAt = a.completedAt;

    const event = { id: a.id, state: "failed", activity: "error", completedAt: a.completedAt };
    if (cleanReason) event.reason = maybeText(cleanReason);
    broadcast("state", event);
    recordDeliverable(a, "failed", a.text, cleanReason || "Task failed");
    emitAlert("failed", a, cleanReason || "Task failed");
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
    editLocks.discardAgent(id);
    a.state = "working";
    a.activity = "thinking";
    a.needsApproval = false;
    a.approvalPrompt = "";
    a.completedAt = null;
    a.lastError = "";
    a.lastActivityAt = Date.now();
    broadcast("state", { id: a.id, state: "recalled", activity: "thinking", reason: "", completedAt: null });
    return true;
  }

  function setAgentState(id, state, extra = {}) {
    const a = agents.get(id);
    if (!a) return false;
    if (!isValidServerTransition(a.state, state)) {
      return false;
    }
    if (["completed", "resting", "failed", "failed_idle"].includes(state)) {
      editLocks.discardAgent(id);
      a.editingFiles = [];
    }
    a.state = state;
    if (extra.activity && ACTIVITY_STATE_SET.has(extra.activity)) {
      a.activity = extra.activity;
    } else if (state === "stalled") {
      a.activity = "waiting";
    } else if (state === "completed" || state === "resting") {
      a.activity = "done";
      a.needsApproval = false;
      a.approvalPrompt = "";
      a.editingFiles = [];
    } else if (FAILURE_STATES.has(state)) {
      a.activity = "error";
      a.needsApproval = false;
      a.approvalPrompt = "";
      a.editingFiles = [];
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
      ...(extra.reason ? { reason: maybeText(extra.reason) } : {}),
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
        emitAlert("stalled", a, `Silent for ${Math.round((nowMs - a.lastActivityAt) / 60000)}m`);
      }
    }
    return stalledIds;
  }

  /**
   * @param {Record<string, any>} [meta]
   */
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
      sessionLabel: maybeText(sessionLabel),
      demo,
      redact: Boolean(redact),
      replay: serializeReplayMeta(replay, { redact }),
    });
  }

  /**
   * @param {Record<string, any>} [meta]
   */
  function resetSession(meta = {}) {
    agents.clear();
    editLocks.clear();
    deliverables.length = 0;
    lastOutputPush.clear();
    lastTelemetryPush.clear();
    seenCollisionKeys.clear();
    castAllocator.reset();

    if ("sessionId" in meta) sessionId = meta.sessionId ?? null;
    if ("sessionLabel" in meta) sessionLabel = String(meta.sessionLabel ?? "");
    if ("sessionActive" in meta) sessionActive = Boolean(meta.sessionActive);
    if ("demo" in meta) demo = Boolean(meta.demo);
    if ("replay" in meta) replay = meta.replay ? { ...meta.replay } : null;

    broadcast("reset", {
      sessionId,
      sessionLabel: maybeText(sessionLabel),
      sessionActive,
      demo,
      redact: Boolean(redact),
      replay: serializeReplayMeta(replay, { redact }),
      coordinator: castAllocator.getCoordinator(),
    });
  }

  function dismissAgent(id) {
    const a = agents.get(id);
    if (!a) return { ok: false, error: "Agent not found" };
    const hasAlert = a.state === "stalled" || a.state === "failed" || a.state === "failed_idle" || Boolean(a.needsApproval);
    if (!hasAlert) return { ok: false, error: "Agent has no active alert to dismiss" };
    a.needsApproval = false;
    a.approvalPrompt = "";
    a.lastError = "";
    a.state = "resting";
    a.activity = "idle";
    a.lastActivityAt = Date.now();
    editLocks.discardAgent(id);
    broadcast("state", { id: a.id, state: "resting", activity: "idle", reason: "", needsApproval: false });
    return { ok: true, agentId: a.id, state: "resting" };
  }

  function removeAgents(ids) {
    const removed = new Set();
    for (const id of ids) {
      if (!agents.delete(id)) continue;
      removed.add(id);
      editLocks.discardAgent(id);
      lastOutputPush.delete(id);
      lastTelemetryPush.delete(id);
      castAllocator.release(id);
    }
    if (removed.size === 0) return;
    for (let i = deliverables.length - 1; i >= 0; i--) {
      if (removed.has(deliverables[i].agentId)) deliverables.splice(i, 1);
    }
    seenCollisionKeys.clear();
    broadcast("snapshot", getSnapshot());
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
    checkFileLock,
    beginEditLock,
    releaseEditLock,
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
    dismissAgent,
    checkStalls,
    setSessionMeta,
    resetSession,
    removeAgents,
  };
}
