/**
 * Read-only Codex JSONL session indexer & live tailer adapter.
 *
 * Preserves all upstream Pixel Office parsing fixes:
 * - 256KB session_meta header read (handles large base-instruction headers)
 * - Strict top-level rec.type === "session_meta" validation
 * - Subagent own `id` vs parent `session_id` distinction
 * - `bornAt` fork-context filter (-2000ms tolerance)
 * - Tail-8 UUID short ID (`ag-...`)
 * - Encrypted `gAAAA...` spawn message filter
 * - `pendingSpawns` hint mapping (call_id -> event_id on "started")
 *
 * Adds:
 * - Multi-session discovery (`listRootSessions()`) and live session switching
 *   (`selectRootSession(sessionId)`).
 */

import fs from "node:fs";
import { randomUUID } from "node:crypto";
import os from "node:os";
import path from "node:path";

import { classifyToolActivity, extractFilePathsFromToolInput } from "../lifecycle-spec.mjs";
import { drainJsonlTail } from "./jsonl-tail.mjs";
import { startPolling } from "./io.mjs";

export const SESSION_META_READ_BYTES = 262144; // 256KB
export const FORK_TOLERANCE_MS = 2000;

const FAILURE_AGENT_STATES = new Set(["failed", "failed_idle"]);
const INACTIVE_AGENT_STATES = new Set(["resting", "failed", "failed_idle"]);
const SETTLED_AGENT_STATES = new Set(["completed", "resting", "failed", "failed_idle"]);

export function safeParseJson(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

export function readableTask(value) {
  if (typeof value !== "string") return "";
  const text = value.replace(/\r/g, "").trim();
  // Recent Codex builds encrypt the spawn message in rollout logs.
  if (!text || /^gAAAA[A-Za-z0-9_-]{40,}$/.test(text)) return "";
  return text;
}

export function shortAgentId(threadId) {
  return "ag-" + String(threadId || Date.now()).replace(/-/g, "").slice(-8);
}

export function payloadText(p) {
  if (!p || typeof p !== "object") return "";
  if (typeof p.text === "string") return p.text;
  if (typeof p.message === "string") return p.message;
  if (Array.isArray(p.content)) {
    return p.content
      .map(c => (c && (c.text || c.output_text)) || "")
      .filter(Boolean)
      .join("\n");
  }
  return "";
}

export function lineTs(line) {
  const m = /"timestamp"\s*:\s*"([^"]+)"/.exec(line);
  if (!m) return 0;
  const ts = new Date(m[1]).getTime();
  return Number.isFinite(ts) ? ts : 0;
}

export function fileIdFromName(filePath) {
  const m = /rollout-.*-([0-9a-f-]{36})\.jsonl$/i.exec(path.basename(filePath));
  return m ? m[1] : "";
}

export function formatSessionLabel(meta) {
  if (!meta || typeof meta !== "object") return "session";
  const base = meta.cwd ? path.basename(meta.cwd) : "session";
  const ver = meta.cli_version ? ` · ${meta.cli_version}` : "";
  return `${base}${ver}`.trim();
}

/**
 * Reads and parses the first line of a rollout JSONL file using a 256KB buffer
 * and enforces the top-level `rec.type === "session_meta"` check.
 */
export function readSessionMeta(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, "r");
    const buf = Buffer.alloc(SESSION_META_READ_BYTES);
    const n = fs.readSync(fd, buf, 0, SESSION_META_READ_BYTES, 0);
    const firstLine = buf.toString("utf8", 0, n).split("\n")[0];
    const rec = safeParseJson(firstLine);
    if (rec && rec.type === "session_meta" && rec.payload && typeof rec.payload === "object") {
      return rec.payload;
    }
    return null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        /* ignore */
      }
    }
  }
}

export function listRolloutsInDir(dir) {
  try {
    return fs.readdirSync(dir)
      .filter(f => f.startsWith("rollout-") && f.endsWith(".jsonl"))
      .map(f => path.join(dir, f));
  } catch {
    return [];
  }
}

/**
 * Finds candidate rollout directories inside sessionsDir:
 * 1) sessionsDir itself (supports flat fixture directories)
 * 2) Recent YYYY/MM/DD date subdirectories (sorted newest-first, up to maxDateDirs)
 */
export function findRolloutDirs(sessionsDir, maxDateDirs = 14) {
  const dirs = [];
  if (!sessionsDir || !fs.existsSync(sessionsDir)) return dirs;

  // Include flat directory if it directly holds rollout-*.jsonl
  if (listRolloutsInDir(sessionsDir).length > 0) {
    dirs.push(sessionsDir);
  }

  // Walk YYYY/MM/DD directories in descending chronological order
  const datedDirs = [];
  let years = [];
  try {
    years = fs.readdirSync(sessionsDir, { withFileTypes: true })
      .filter(d => d.isDirectory() && /^\d{4}$/.test(d.name))
      .map(d => d.name)
      .sort()
      .reverse();
  } catch {
    return dirs;
  }

  for (const year of years) {
    const yearDir = path.join(sessionsDir, year);
    let months = [];
    try {
      months = fs.readdirSync(yearDir, { withFileTypes: true })
        .filter(d => d.isDirectory() && /^\d{2}$/.test(d.name))
        .map(d => d.name)
        .sort()
        .reverse();
    } catch {
      continue;
    }
    for (const month of months) {
      const monthDir = path.join(yearDir, month);
      let days = [];
      try {
        days = fs.readdirSync(monthDir, { withFileTypes: true })
          .filter(d => d.isDirectory() && /^\d{2}$/.test(d.name))
          .map(d => d.name)
          .sort()
          .reverse();
      } catch {
        continue;
      }
      for (const day of days) {
        datedDirs.push(path.join(monthDir, day));
        if (datedDirs.length >= maxDateDirs) break;
      }
      if (datedDirs.length >= maxDateDirs) break;
    }
    if (datedDirs.length >= maxDateDirs) break;
  }

  return [...dirs, ...datedDirs];
}

export function createCodexJsonlAdapter({
  store = undefined,
  sessionsDir = path.join(os.homedir(), ".codex", "sessions"),
  pollMs = 700,
  indexTtlMs = 5000,
  maxDateDirs = 14,
} = {}) {
  const fileOffsets = new Map();     // filePath -> JSONL cursor
  const sessionIndex = new Map();    // ownId -> { id, file, isSub, parent, agentPath, nick, bornAt, label, mtime }
  const fileToId = new Map();        // filePath -> ownId (for mtime cache hits)
  const pendingSpawns = new Map();   // callId -> { task }
  const currentTurns = new Map();    // worker id -> latest Codex turn id

  let rootFile = null;
  let rootId = null;
  let pinnedRootId = null;
  let lastIndexBuild = 0;
  let anonCounter = 0;
  let timer = null;

  function onSpawnHint(callId, params) {
    if (!params || typeof params !== "object") return;
    const taskName = String(params.task_name || "").trim();
    const task = readableTask(params.message) || taskName;
    if (callId && task) {
      pendingSpawns.set(String(callId), { task });
    }
  }

  function onActivity(ev, eventAt) {
    if (!ev || typeof ev !== "object") return;
    const threadId = ev.agent_thread_id;
    const name = (ev.agent_path || "").split("/").filter(Boolean).pop() || `agent-${++anonCounter}`;
    const kind = String(ev.kind || "").toLowerCase();
    const eventKey = String(ev.event_id || "");
    const hint = kind === "started" ? pendingSpawns.get(eventKey) : null;

    let a = store.findAgentByThreadId(threadId);
    if (!a) {
      a = store.spawnAgent({
        id: shortAgentId(threadId),
        name,
        threadId,
        model: ev.model,
        task: hint?.task || name,
        state: "working",
        text: "Starting work...",
      });
    } else {
      if (hint?.task && hint.task !== a.task) store.updateTask(a.id, hint.task);
      if (ev.model) store.updateAgentTelemetry(a.id, { model: ev.model });
    }

    if (hint) pendingSpawns.delete(eventKey);

    if (kind === "started") {
      // A duplicate/late started event must not revive an already failed worker.
      if (!FAILURE_AGENT_STATES.has(a.state)) {
        store.setAgentState(a.id, "working", undefined, eventAt);
      }
    } else if (kind === "interacted") {
      store.recallAgent(a.id, eventAt);
    } else if (kind && /complete|finish|done|closed/i.test(kind)) {
      if (!INACTIVE_AGENT_STATES.has(a.state)) {
        store.completeAgent(a.id, undefined, eventAt);
      }
    } else if (kind && /error|fail|abort|interrupt|pause|cancel|stop|terminat|crash|exception/i.test(kind)) {
      if (!SETTLED_AGENT_STATES.has(a.state)) store.failAgent(a.id, kind, eventAt);
    }
  }

  function processRootLine(line) {
    const rec = safeParseJson(line);
    if (!rec || !rec.payload) return;
    const p = rec.payload;

    if (rec.type === "session_meta") {
      store.setSessionMeta({
        sessionId: p.id || p.session_id || rootId,
        sessionLabel: formatSessionLabel(p),
        sessionActive: true,
        demo: false,
      });
      return;
    }

    if (rec.type === "response_item" && p.type === "function_call"
        && p.namespace === "collaboration" && p.name === "spawn_agent") {
      try {
        const params = typeof p.arguments === "string"
          ? JSON.parse(p.arguments || "{}")
          : (p.arguments || {});
        onSpawnHint(p.call_id, params);
      } catch {
        /* encrypted or malformed argument envelope: ignore */
      }
      return;
    }

    if (p.type === "sub_agent_activity") {
      onActivity(p, Date.parse(rec.timestamp));
      return;
    }

    if (rec.type === "event_msg" && p.type === "turn_aborted") {
      // A parent turn ending does not establish the outcome of its children.
      store.setSessionMeta({ sessionActive: false });
      return;
    }

    if (rec.type === "event_msg" && p.type === "error") {
      store.setSessionMeta({ sessionActive: false });
      return;
    }

    if (rec.type === "event_msg" && p.type === "task_complete") {
      store.setSessionMeta({ sessionActive: false });
      return;
    }
  }

  function processAgentLine(agent, line) {
    const rec = safeParseJson(line);
    if (!rec || !rec.payload || !agent) return;
    const p = rec.payload;
    const eventAt = rec.timestamp ? Date.parse(rec.timestamp) : NaN;
    const recordAt = Number.isFinite(eventAt) ? eventAt : Date.now();

    if ((rec.type === "turn_context" || rec.type === "session_meta") && p.model) {
      store.updateAgentTelemetry(agent.id, { model: p.model }, { now: recordAt, forceBroadcast: true });
    }

    if (rec.type === "response_item" && p.type === "function_call"
        && p.namespace === "collaboration" && p.name === "spawn_agent") {
      try {
        const params = typeof p.arguments === "string"
          ? JSON.parse(p.arguments || "{}")
          : (p.arguments || {});
        onSpawnHint(p.call_id, params);
      } catch {
        /* malformed/encrypted argument envelope: ignore */
      }
      return;
    }

    if (rec.type === "response_item" && (p.type === "function_call" || p.type === "custom_tool_call")) {
      const toolName = String(p.name || p.tool || "");
      let args = {};
      try {
        args = typeof p.arguments === "string" ? JSON.parse(p.arguments || "{}") : (p.arguments || p.input || {});
      } catch {
        args = {};
      }
      const files = extractFilePathsFromToolInput(toolName, typeof args === "object" ? args : { patch: args });
      store.updateAgentTelemetry(agent.id, {
        harness: "codex",
        activity: classifyToolActivity(toolName),
        lastTool: toolName,
        files,
      }, { now: recordAt });
      return;
    }

    if (rec.type === "event_msg" && p.type === "token_count" && p.info) {
      const usage = p.info.total_token_usage || p.info.last_token_usage;
      if (usage && typeof usage === "object") {
        store.updateAgentTelemetry(agent.id, {
          harness: "codex",
          tokens: {
            mode: p.info.total_token_usage ? "set" : "add",
            input: Number(usage.input_tokens || 0),
            output: Number(usage.output_tokens || 0),
            cached: Number(usage.cached_input_tokens || 0),
            total: Number(usage.total_tokens || 0),
            contextLimit: Number(p.info.model_context_window || 128000),
            estimated: false,
          },
        }, { now: recordAt });
      }
      return;
    }

    if (p.type === "sub_agent_activity") {
      onActivity(p, eventAt);
      return;
    }

    if (rec.type === "event_msg" && (p.type === "task_started" || p.type === "turn_started")) {
      if (p.turn_id) currentTurns.set(agent.id, String(p.turn_id));
      if (SETTLED_AGENT_STATES.has(agent.state)) store.recallAgent(agent.id, eventAt);
      return;
    }

    // Rollouts can contain inherited or delayed events from an earlier turn.
    const currentTurn = currentTurns.get(agent.id);
    if (rec.type === "event_msg" && currentTurn && p.turn_id && String(p.turn_id) !== currentTurn) return;

    if (p.type === "turn_aborted") {
      // A terminal turn stays settled until a new task_started arrives.
      if (!SETTLED_AGENT_STATES.has(agent.state)) store.failAgent(agent.id, p.reason || "interrupted", eventAt);
      return;
    }

    if (p.type === "error") {
      if (!SETTLED_AGENT_STATES.has(agent.state)) store.failAgent(agent.id, p.message || "error", eventAt);
      return;
    }

    if (p.type === "task_complete") {
      store.completeAgent(agent.id, p.last_agent_message, eventAt);
      return;
    }

    if (rec.type === "response_item" && p.type === "message" && p.role === "assistant") {
      const t = payloadText(p);
      if (t) store.pushAgentText(agent.id, t, { at: recordAt, source: "response_item" });
      return;
    }

    if (p.type === "agent_message") {
      const t = payloadText(p);
      if (t) store.pushAgentText(agent.id, t, { at: recordAt, source: "agent_message" });
    }
  }

  function processAgentLineSince(agent, line, sinceMs) {
    // Subagent rollout files begin with forked parent context (older timestamps);
    // skip records older than the thread's own birth minus 2000ms tolerance.
    if (sinceMs) {
      const t = lineTs(line);
      if (t && t < sinceMs - FORK_TOLERANCE_MS) return;
    }
    processAgentLine(agent, line);
  }

  function discoverSubagent(id, info) {
    const existing = store.findAgentByThreadId(id);
    const source = { sessionPath: info.file, resumeCommand: `codex resume ${id}` };
    if (existing) {
      if (existing.sessionPath !== info.file) {
        store.updateAgentTelemetry(existing.id, source, { touchActivity: false, forceBroadcast: true });
      }
      return existing;
    }
    const name = (info.agentPath || "").split("/").filter(Boolean).pop()
      || info.nick
      || `agent-${++anonCounter}`;
    return store.spawnAgent({
      id: shortAgentId(id),
      name,
      threadId: id,
      state: "working",
      activity: "thinking",
      harness: "codex",
      model: info.model,
      ...source,
      text: "Starting work...",
      task: name,
    });
  }

  function belongsToTree(info, visited = new Set()) {
    if (!info || !info.parent || !rootId) return false;
    if (info.parent === rootId) return true;
    if (store.findAgentByThreadId(info.parent)) return true;
    if (visited.has(info.parent)) return false;
    visited.add(info.parent);
    const parentInfo = sessionIndex.get(info.parent);
    return parentInfo ? belongsToTree(parentInfo, visited) : false;
  }

  function readNewLines(file) {
    let cursor = fileOffsets.get(file);
    if (!cursor) {
      cursor = {};
      fileOffsets.set(file, cursor);
    }
    try {
      return drainJsonlTail(file, cursor);
    } catch {
      return [];
    }
  }

  function rebuildIndex() {
    const seenFiles = new Set();
    for (const dir of findRolloutDirs(sessionsDir, maxDateDirs)) {
      for (const file of listRolloutsInDir(dir)) {
        seenFiles.add(file);
        let mtime;
        try {
          mtime = fs.statSync(file).mtimeMs;
        } catch {
          continue;
        }

        const cachedId = fileToId.get(file) || fileIdFromName(file);
        const existing = sessionIndex.get(cachedId);
        if (existing && existing.file === file && existing.mtime === mtime) {
          continue;
        }

        const meta = readSessionMeta(file);
        if (!meta) continue;

        const isSub = meta.thread_source === "subagent"
          || Boolean(meta.source && typeof meta.source === "object" && meta.source.subagent);
        const spawn = meta.source && typeof meta.source === "object" && meta.source.subagent
          ? meta.source.subagent.thread_spawn
          : null;

        // In subagent thread files, `session_id` is the PARENT session ID and
        // `id` is the subagent thread's own ID. Root files have id === session_id.
        const ownId = meta.id || meta.session_id || cachedId || randomUUID();
        const bornAt = meta.timestamp ? new Date(meta.timestamp).getTime() : 0;

        sessionIndex.set(ownId, {
          id: ownId,
          file,
          isSub: Boolean(isSub),
          parent: spawn ? spawn.parent_thread_id : null,
          agentPath: spawn ? spawn.agent_path : null,
          nick: spawn ? spawn.agent_nickname : null,
          model: meta.model,
          bornAt: Number.isFinite(bornAt) ? bornAt : 0,
          label: formatSessionLabel(meta),
          mtime,
        });
        fileToId.set(file, ownId);
      }
    }

    // Prune deleted files from index
    for (const [id, info] of sessionIndex) {
      if (!seenFiles.has(info.file)) {
        sessionIndex.delete(id);
        fileToId.delete(info.file);
      }
    }

    lastIndexBuild = Date.now();
  }

  function tailActiveSession() {
    if (!rootFile || !rootId) return;

    for (const line of readNewLines(rootFile)) {
      processRootLine(line);
    }

    // Subagents: discover via parent chain in index, then tail their files.
    for (const [id, info] of sessionIndex) {
      if (!info.isSub || !belongsToTree(info)) continue;
      const agent = discoverSubagent(id, info);
      for (const line of readNewLines(info.file)) {
        processAgentLineSince(agent, line, info.bornAt);
      }
    }
  }

  function poll() {
    if (!lastIndexBuild || Date.now() - lastIndexBuild > indexTtlMs) {
      rebuildIndex();
    }

    let targetId = null;
    let targetInfo = null;

    if (pinnedRootId && sessionIndex.has(pinnedRootId) && !sessionIndex.get(pinnedRootId).isSub) {
      targetId = pinnedRootId;
      targetInfo = sessionIndex.get(pinnedRootId);
    } else {
      // Auto-follow newest non-subagent rollout
      let newestMtime = -1;
      for (const [id, info] of sessionIndex) {
        if (!info.isSub && info.mtime > newestMtime) {
          newestMtime = info.mtime;
          targetId = id;
          targetInfo = info;
        }
      }
    }

    if (targetInfo && targetInfo.file !== rootFile) {
      const switching = rootFile !== null;
      rootFile = targetInfo.file;
      rootId = targetId;
      fileOffsets.clear();
      pendingSpawns.clear();
      currentTurns.clear();
      if (switching) {
        store.resetSession({
          sessionId: rootId,
          sessionLabel: targetInfo.label,
          sessionActive: true,
          demo: false,
          replay: null,
        });
      } else {
        store.setSessionMeta({
          sessionId: rootId,
          sessionLabel: targetInfo.label,
          sessionActive: true,
          demo: false,
          replay: null,
        });
      }
    }

    tailActiveSession();
  }

  function listRootSessions() {
    rebuildIndex();
    const roots = [];
    for (const [id, info] of sessionIndex) {
      if (info.isSub) continue;
      roots.push({
        id,
        label: info.label,
        file: info.file,
        mtime: info.mtime,
        active: id === rootId,
      });
    }
    roots.sort((a, b) => b.mtime - a.mtime);
    return roots;
  }

  function selectRootSession(sessionId) {
    rebuildIndex();

    if (sessionId === null || sessionId === "auto") {
      pinnedRootId = null;
      poll();
      return { ok: true, sessionId: rootId, pinned: false };
    }

    const info = sessionIndex.get(String(sessionId));
    if (!info || info.isSub) {
      return { ok: false, error: `Root session not found: ${sessionId}` };
    }

    pinnedRootId = info.id;
    rootId = info.id;
    rootFile = info.file;
    fileOffsets.clear();
    pendingSpawns.clear();
    currentTurns.clear();

    store.resetSession({
      sessionId: rootId,
      sessionLabel: info.label,
      sessionActive: true,
      demo: false,
      replay: null,
    });

    tailActiveSession();
    return { ok: true, sessionId: rootId, label: info.label, pinned: true };
  }

  function start() {
    if (timer) return;
    timer = startPolling(poll, pollMs);
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  return {
    start,
    stop,
    poll,
    rebuildIndex,
    listRootSessions,
    selectRootSession,
    getCurrentSessionId: () => rootId,
    processRootLine,
    processAgentLine,
    processAgentLineSince,
  };
}
