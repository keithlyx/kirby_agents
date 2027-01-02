/**
 * Read-only OpenCode session indexer & live poller adapter.
 *
 * Supports both OpenCode local storage formats:
 *   1. Flat JSON storage (~/.local/share/opencode/storage/{session,message,part}/)
 *      and legacy project-scoped (~/.local/share/opencode/project/<hash>/storage/session/)
 *   2. SQLite database (~/.local/share/opencode/opencode.db) via built-in Node 22.5+
 *      `node:sqlite` loaded lazily in strictly read-only mode (never migrates/writes DB).
 *
 * Handles both OpenCode V1 (bash, task, filePath) and V2 (shell, subagent, path) tool schemas.
 */

import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

import { classifyToolActivity, extractFilePathsFromToolInput } from "../lifecycle-spec.mjs";
import { readJsonFile, startPolling } from "./io.mjs";

const DEFAULT_CONTEXT_LIMIT = 200000;
const require = createRequire(import.meta.url);

export function defaultOpenCodeDir() {
  if (process.platform === "win32" && process.env.APPDATA) {
    return path.join(process.env.APPDATA, "opencode");
  }
  const xdgData = process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
  return path.join(xdgData, "opencode");
}

function shortOcId(sessionId) {
  return "oc-" + String(sessionId || Date.now()).replace(/[^a-zA-Z0-9]/g, "").slice(-8);
}

function listJsonFilesRecursive(dir, out = [], maxDepth = 4, depth = 0) {
  if (!dir || depth > maxDepth || !fs.existsSync(dir)) return out;
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      listJsonFilesRecursive(full, out, maxDepth, depth + 1);
    } else if (entry.name.endsWith(".json")) {
      out.push(full);
    }
  }
  return out;
}

function formatOpenCodeLabel(session) {
  const dirBase = session.directory ? path.basename(session.directory) : "";
  const title = session.title || dirBase || session.id.slice(-8);
  return `[OpenCode] ${title}`;
}

function loadNodeSqlite() {
  try {
    const mod = require("node:sqlite");
    return mod?.DatabaseSync || null;
  } catch {
    return null;
  }
}

export function createOpenCodeAdapter({
  store = undefined,
  dataDir = defaultOpenCodeDir(),
  pollMs = 1200,
  indexTtlMs = 4000,
} = {}) {
  const sessionIndex = new Map(); // id -> { id, parentId, title, label, directory, mtime, source, file? }
  // Revisions live only for the selected root and its current descendants.
  // Keep per-record progress for the whole active history so advancing a long
  // session never causes old additive events to be applied again.
  const messageProgress = new Map();
  const recordRevisions = new Map();
  const sourceCache = new Map();
  const indexCache = new Map();
  const pollingStats = { jsonReads: 0, sqliteQueries: 0, sqliteIndexBuilds: 0, appliedRecords: 0 };
  let revisionCounter = 0;
  let tailDb = null;
  let tailDbIdentity = null;
  let sqliteProgress = null;
  let activeRootId = null;
  let pinnedRootId = null;
  let lastIndexBuild = 0;
  let sqliteClass = undefined;
  let timer = null;

  function applyMessageRecord(session, msg, parts = []) {
    if (!msg || typeof msg !== "object") return;
    const msgId = String(msg.id || "");
    const progressKey = JSON.stringify([session.id, msgId]);
    let progress = messageProgress.get(progressKey);
    if (!progress) {
      progress = { parts: new Map(), tokens: null, error: null };
      messageProgress.set(progressKey, progress);
    }
    const agent = store.findAgentByThreadId(session.id) || store.spawnAgent({
      id: shortOcId(session.id),
      name: session.agent || (session.parentId ? `Sub-${session.id.slice(-6)}` : "OpenCode"),
      threadId: session.id,
      task: session.title || session.label || "OpenCode session",
      state: "working",
      activity: "thinking",
      harness: "opencode",
      sessionPath: session.file || path.join(dataDir, "opencode.db"),
      resumeCommand: `opencode -s ${session.id}`,
      text: "Starting OpenCode session…",
      spawnedAt: session.createdAt || Date.now(),
      tokens: { input: 0, output: 0, cached: 0, total: 0, contextLimit: DEFAULT_CONTEXT_LIMIT, estimated: false },
    });

    const msgTime = Number(msg.time?.completed || msg.time?.created || msg.time_created);
    const recordAt = Number.isFinite(msgTime) ? msgTime : Date.now();

    if (msg.role === "assistant" && msg.modelID) {
      store.updateAgentTelemetry(agent.id, { model: msg.modelID }, { now: recordAt });
    }

    if (msg.role === "user") {
      const userText = parts
        .filter((p) => p && p.type === "text" && typeof p.text === "string")
        .map((p) => p.text.trim())
        .filter(Boolean)
        .join("\n");
      if (userText) {
        store.updateTask(agent.id, userText.slice(0, 200));
      }
    }

    if (msg.tokens && typeof msg.tokens === "object") {
      const cached = Number(msg.tokens.cache?.read || 0) + Number(msg.tokens.cache?.write || 0);
      const next = {
        input: Math.max(0, Number(msg.tokens.input || 0)),
        output: Math.max(0, Number(msg.tokens.output || 0) + Number(msg.tokens.reasoning || 0)),
        cached: Math.max(0, cached),
      };
      const previous = progress.tokens;
      if (!previous || Object.keys(next).some((key) => next[key] !== previous[key])) {
        const delta = Object.fromEntries(Object.keys(next).map((key) => [key, next[key] - (previous?.[key] || 0)]));
        const tokens = Object.values(delta).some((value) => value < 0)
          ? { ...Object.fromEntries(Object.keys(next).map((key) => [key, Math.max(0, (agent.tokens?.[key] || 0) + delta[key])])) }
          : { mode: "add", ...delta };
        store.updateAgentTelemetry(agent.id, {
          harness: "opencode",
          tokens: { ...tokens, estimated: false, contextLimit: DEFAULT_CONTEXT_LIMIT },
        }, { now: recordAt });
        progress.tokens = next;
      }
    }

    if (msg.error && JSON.stringify(msg.error) !== progress.error) {
      const errMsg = typeof msg.error === "string"
        ? msg.error
        : msg.error.data?.message || msg.error.name || msg.error.type || "OpenCode error";
      store.failAgent(agent.id, errMsg, msgTime);
      progress.error = JSON.stringify(msg.error);
    }

    for (const [index, part] of parts.entries()) {
      if (!part || typeof part !== "object") continue;
      const partKey = part.id ? `id:${part.id}` : `index:${index}`;
      const revision = JSON.stringify(part);
      if (progress.parts.get(partKey) === revision) continue;

      if (part.type === "text" && typeof part.text === "string" && part.text.trim() && msg.role === "assistant") {
        store.pushAgentText(agent.id, part.text.trim(), { at: recordAt, source: "opencode_text" });
        store.updateAgentTelemetry(agent.id, { harness: "opencode", activity: "thinking" }, { now: recordAt });
      } else if (part.type === "compaction") {
        store.updateAgentTelemetry(agent.id, {
          harness: "opencode",
          activity: "thinking",
          lastTool: "context compaction",
        }, { now: recordAt });
      } else if (part.type === "tool" || part.type === "tool_use") {
        const toolName = String(part.tool || part.name || "tool");
        const input = part.state?.input || part.input || {};
        const status = String(part.state?.status || "").toLowerCase();
        const files = extractFilePathsFromToolInput(toolName, typeof input === "object" ? input : { patch: input });
        const activity = status === "error" ? "error" : classifyToolActivity(toolName);
        store.updateAgentTelemetry(agent.id, {
          harness: "opencode",
          activity,
          lastTool: toolName,
          files,
        }, { now: recordAt });
        if (status === "error") {
          const errText = part.state?.error || `${toolName} failed`;
          store.failAgent(agent.id, String(errText));
        }
      }
      progress.parts.set(partKey, revision);
    }

    if (msg.role === "assistant" && msg.finish && msg.finish !== "tool-calls" && msg.finish !== "length") {
      if (msg.finish === "stop" && !msg.error && agent.state === "working") {
        store.completeAgent(agent.id, undefined, msgTime);
      }
    }
  }

  function scanJsonStorage() {
    const storageDir = path.join(dataDir, "storage");
    const sessionRoot = path.join(storageDir, "session");
    if (!fs.existsSync(sessionRoot)) return;

    const files = listJsonFilesRecursive(sessionRoot, [], 3);
    for (const key of indexCache.keys()) if (!files.includes(key)) indexCache.delete(key);
    for (const file of files) {
      const data = readCachedJson(file, indexCache)?.data;
      if (!data || typeof data !== "object" || !data.id) continue;
      const mtime = Number(data.time?.updated || data.time?.created) || fs.statSync(file).mtimeMs;
      sessionIndex.set(data.id, {
        id: data.id,
        parentId: data.parentID || data.parent_id || null,
        title: String(data.title || ""),
        label: formatOpenCodeLabel(data),
        directory: String(data.directory || ""),
        agent: data.agent || "",
        createdAt: Number(data.time?.created) || mtime,
        mtime,
        source: "json",
        file,
      });
    }
  }

  function readCachedJson(file, cache = sourceCache, owner = null) {
    try {
      const stat = fs.statSync(file, { bigint: true });
      const revision = `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
      const previous = cache.get(file);
      if (previous?.revision === revision) return previous;
      pollingStats.jsonReads++;
      const data = readJsonFile(file);
      if (!data) return null; // Retry an incomplete write on the next poll.
      const entry = { revision, data, version: ++revisionCounter, owner };
      cache.set(file, entry);
      return entry;
    } catch {
      return null;
    }
  }

  function readJsonSessionMessages(sessionId) {
    const msgDir = path.join(dataDir, "storage", "message", sessionId);
    const partRoot = path.join(dataDir, "storage", "part");
    const messages = listJsonFilesRecursive(msgDir, [], 1)
      .map((f) => readCachedJson(f, sourceCache, sessionId))
      .filter((entry) => entry?.data?.id);
    messages.sort((a, b) => (a.data.time?.created || 0) - (b.data.time?.created || 0));

    return messages.map(({ data: msg, version }) => {
      const partDir = path.join(partRoot, msg.id);
      let parts = [];
      let versions = [];
      if (fs.existsSync(partDir)) {
        const entries = listJsonFilesRecursive(partDir, [], 1)
          .map((f) => readCachedJson(f, sourceCache, sessionId))
          .filter(Boolean)
          .sort((a, b) => (a.data.time?.start || a.data.time?.created || 0) - (b.data.time?.start || b.data.time?.created || 0));
        parts = entries.map((entry) => entry.data);
        versions = entries.map((entry) => entry.version);
      } else if (Array.isArray(msg.parts)) {
        parts = msg.parts;
      } else if (Array.isArray(msg.content)) {
        parts = msg.content;
      }
      return { msg, parts, revision: JSON.stringify([version, ...versions]) };
    });
  }

  function scanSqliteStorage() {
    const dbFile = path.join(dataDir, "opencode.db");
    if (!sqliteClass || !fs.existsSync(dbFile)) return;
    let db;
    try {
      db = new sqliteClass(dbFile, { readOnly: true });
      pollingStats.sqliteIndexBuilds++;
      const rows = db.prepare("SELECT id, parent_id, title, directory, time_created, time_updated FROM session").all();
      for (const row of rows) {
        if (!row?.id) continue;
        const mtime = Number(row.time_updated || row.time_created) || Date.now();
        sessionIndex.set(row.id, {
          id: row.id,
          parentId: row.parent_id || null,
          title: String(row.title || ""),
          label: formatOpenCodeLabel({ id: row.id, title: row.title, directory: row.directory }),
          directory: String(row.directory || ""),
          agent: "",
          createdAt: Number(row.time_created) || mtime,
          mtime,
          source: "sqlite",
          file: dbFile,
        });
      }
    } catch {
      /* Ignore incompatible schema versions or transient WAL locks; read-only adapter never mutates DB */
    } finally {
      try {
        db?.close();
      } catch {
        /* ignore */
      }
    }
  }

  function readSqliteSessionMessages(sessionId) {
    pollingStats.sqliteQueries += 2;
    const msgRows = tailDb.prepare(
      "SELECT id, time_created, data FROM message WHERE session_id = ? ORDER BY time_created ASC"
    ).all(sessionId);
    const partRows = tailDb.prepare(
      "SELECT part.id, part.message_id, part.data FROM part JOIN message ON message.id = part.message_id WHERE message.session_id = ? ORDER BY part.rowid ASC"
    ).all(sessionId);
    const partsByMessage = new Map();
    for (const part of partRows) {
      if (!partsByMessage.has(part.message_id)) partsByMessage.set(part.message_id, []);
      partsByMessage.get(part.message_id).push(part);
    }
    return msgRows.map((row) => {
      const entry = cachedSqliteRow(`sqlite:message:${row.id}`, row.data, sessionId);
      const msg = { ...entry.data, id: row.id, time: { created: row.time_created, ...(entry.data.time || {}) } };
      const entries = (partsByMessage.get(row.id) || []).map((part) => {
        const cached = cachedSqliteRow(`sqlite:part:${part.id}`, part.data, sessionId);
        return { data: { ...cached.data, id: part.id }, version: cached.version };
      });
      return {
        msg,
        parts: entries.map((part) => part.data),
        revision: JSON.stringify([row.time_created, entry.version, ...entries.map((part) => part.version)]),
      };
    });
  }

  function cachedSqliteRow(key, raw, owner) {
    const previous = sourceCache.get(key);
    if (previous?.raw === raw) return previous;
    const entry = { raw, data: typeof raw === "string" ? safeParseOrEmpty(raw) : {}, version: ++revisionCounter, owner };
    sourceCache.set(key, entry);
    return entry;
  }

  function closeTailDb() {
    try { tailDb?.close(); } catch { /* ignore */ }
    tailDb = null;
    tailDbIdentity = null;
    sqliteProgress = null;
  }

  function sqliteChanged(targets) {
    if (!sqliteClass || !targets.length) return false;
    const dbFile = path.join(dataDir, "opencode.db");
    try {
      const stat = fs.statSync(dbFile, { bigint: true });
      const identity = `${stat.dev}:${stat.ino}`;
      if (!tailDb || identity !== tailDbIdentity) {
        closeTailDb();
        tailDb = new sqliteClass(dbFile, { readOnly: true });
        tailDbIdentity = identity;
      }
      // data_version is meaningful across reads on the same connection and
      // observes commits in the WAL as well as changes to the main file.
      pollingStats.sqliteQueries++;
      const version = tailDb.prepare("PRAGMA data_version").get().data_version;
      const progress = JSON.stringify([version, ...targets.map((target) => target.id).sort()]);
      return progress === sqliteProgress ? false : progress;
    } catch {
      closeTailDb();
      return false;
    }
  }
  function safeParseOrEmpty(raw) {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }

  function rebuildIndex() {
    // Discovery can also be used by coordinators that call poll() directly.
    // Load SQLite only when a database exists, with JSON fallback on older Node.
    if (sqliteClass === undefined && fs.existsSync(path.join(dataDir, "opencode.db"))) {
      sqliteClass = loadNodeSqlite();
    }
    sessionIndex.clear();
    scanJsonStorage();
    scanSqliteStorage();
    lastIndexBuild = Date.now();
  }

  function ensureIndex() {
    if (!lastIndexBuild || Date.now() - lastIndexBuild > indexTtlMs) rebuildIndex();
  }

  function belongsToRoot(info, visited = new Set()) {
    if (!info || !activeRootId) return false;
    if (info.id === activeRootId) return true;
    if (!info.parentId || visited.has(info.parentId)) return false;
    if (info.parentId === activeRootId) return true;
    visited.add(info.parentId);
    const parent = sessionIndex.get(info.parentId);
    return parent ? belongsToRoot(parent, visited) : false;
  }

  function tailActive() {
    if (!activeRootId) return;
    const targets = [...sessionIndex.values()].filter((s) => belongsToRoot(s));
    const targetIds = new Set(targets.map((s) => s.id));
    for (const [key, entry] of sourceCache) {
      if (entry.owner && !targetIds.has(entry.owner)) sourceCache.delete(key);
    }
    for (const key of messageProgress.keys()) {
      if (!targetIds.has(JSON.parse(key)[0])) messageProgress.delete(key);
    }
    for (const key of recordRevisions.keys()) {
      if (!targetIds.has(JSON.parse(key)[0])) recordRevisions.delete(key);
    }
    const sqliteTargets = targets.filter((s) => s.source === "sqlite");
    const dbProgress = sqliteChanged(sqliteTargets);
    for (const s of targets) {
      if (s.source === "sqlite" && !dbProgress) continue;
      let records;
      try {
        records = s.source === "sqlite" ? readSqliteSessionMessages(s.id) : readJsonSessionMessages(s.id);
      } catch {
        // An incompatible or temporarily locked database is retried next poll.
        return;
      }
      for (const { msg, parts, revision } of records) {
        const key = JSON.stringify([s.id, String(msg.id)]);
        if (recordRevisions.get(key) === revision) continue;
        applyMessageRecord(s, msg, parts);
        pollingStats.appliedRecords++;
        recordRevisions.set(key, revision);
      }
    }
    // Advance only after all queries and applications succeed. A failed poll
    // retries the same revisions, with per-message progress preventing repeats.
    if (dbProgress) sqliteProgress = dbProgress;
    for (const key of sourceCache.keys()) {
      if (!key.startsWith("sqlite:") && !fs.existsSync(key)) sourceCache.delete(key);
    }
  }

  function clearProgress() {
    messageProgress.clear();
    recordRevisions.clear();
    sourceCache.clear();
    closeTailDb();
  }

  function listRootSessions() {
    ensureIndex();
    const list = [];
    for (const info of sessionIndex.values()) {
      if (info.parentId) continue;
      list.push({
        id: info.id,
        label: info.label,
        harness: "opencode",
        file: info.file,
        mtime: info.mtime,
        active: info.id === activeRootId,
      });
    }
    list.sort((a, b) => b.mtime - a.mtime);
    return list;
  }

  function selectRootSession(sessionId, { reset = true } = {}) {
    ensureIndex();
    if (sessionId === null || sessionId === "auto") {
      pinnedRootId = null;
      poll();
      return { ok: true, sessionId: activeRootId, pinned: false };
    }
    // An explicit selection may name a session created since the last scan.
    if (!sessionIndex.has(String(sessionId))) rebuildIndex();
    const info = sessionIndex.get(String(sessionId));
    if (!info || info.parentId) {
      return { ok: false, error: `OpenCode root session not found: ${sessionId}` };
    }
    const changed = activeRootId !== info.id;
    pinnedRootId = info.id;
    activeRootId = info.id;
    if (changed || reset) clearProgress();
    if (reset) {
      store.resetSession({
        sessionId: info.id,
        sessionLabel: info.label,
        sessionActive: true,
        demo: false,
        replay: null,
      });
    }
    tailActive();
    return { ok: true, sessionId: info.id, label: info.label, pinned: true };
  }

  function poll() {
    ensureIndex();
    let target = null;
    if (pinnedRootId && sessionIndex.has(pinnedRootId) && !sessionIndex.get(pinnedRootId).parentId) {
      target = sessionIndex.get(pinnedRootId);
    } else {
      for (const info of sessionIndex.values()) {
        if (info.parentId) continue;
        if (!target || info.mtime > target.mtime) target = info;
      }
    }
    if (target && target.id !== activeRootId) {
      const switching = activeRootId !== null;
      activeRootId = target.id;
      clearProgress();
      if (switching) {
        store.resetSession({
          sessionId: target.id,
          sessionLabel: target.label,
          sessionActive: true,
          demo: false,
          replay: null,
        });
      } else {
        store.setSessionMeta({
          sessionId: target.id,
          sessionLabel: target.label,
          sessionActive: true,
          demo: false,
          replay: null,
        });
      }
    }
    tailActive();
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
    closeTailDb();
  }

  return {
    harness: "opencode",
    start,
    stop,
    poll,
    rebuildIndex,
    listRootSessions,
    selectRootSession,
    getCurrentSessionId: () => activeRootId,
    getPollingStats: () => ({ ...pollingStats, messages: messageProgress.size, records: recordRevisions.size, cachedSources: sourceCache.size }),
    applyMessageRecord,
  };
}
