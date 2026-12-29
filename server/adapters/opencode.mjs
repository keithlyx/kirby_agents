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
import os from "node:os";
import path from "node:path";

import { classifyToolActivity } from "../lifecycle-spec.mjs";

const DEFAULT_CONTEXT_LIMIT = 200000;

function safeReadJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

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

function extractOpenCodeFiles(input) {
  if (!input || typeof input !== "object") return [];
  const candidates = [input.path, input.filePath, input.file_path, input.file];
  return candidates.filter((v) => typeof v === "string" && v.trim()).map((v) => v.trim());
}

function formatOpenCodeLabel(session) {
  const dirBase = session.directory ? path.basename(session.directory) : "";
  const title = session.title || dirBase || session.id.slice(-8);
  return `[OpenCode] ${title}`;
}

async function loadNodeSqlite() {
  try {
    const mod = await import("node:sqlite");
    return mod?.DatabaseSync || null;
  } catch {
    return null;
  }
}

export function createOpenCodeAdapter({
  store,
  dataDir = defaultOpenCodeDir(),
  pollMs = 1200,
  indexTtlMs = 4000,
} = {}) {
  const sessionIndex = new Map(); // id -> { id, parentId, title, label, directory, mtime, source, file? }
  const seenPartIds = new Set();
  const seenMessageIds = new Set();
  let activeRootId = null;
  let pinnedRootId = null;
  let lastIndexBuild = 0;
  let sqliteClass = undefined;
  let timer = null;

  function applyMessageRecord(session, msg, parts = []) {
    if (!msg || typeof msg !== "object") return;
    const msgId = String(msg.id || "");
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

    const msgTime = msg.time?.completed || msg.time?.created || msg.time_created || Date.now();
    const recordAt = Number.isFinite(Number(msgTime)) ? Number(msgTime) : Date.now();

    if (msg.role === "user" && !seenMessageIds.has(msgId)) {
      const userText = parts
        .filter((p) => p && p.type === "text" && typeof p.text === "string")
        .map((p) => p.text.trim())
        .filter(Boolean)
        .join("\n");
      if (userText) {
        store.updateTask(agent.id, userText.slice(0, 200));
      }
      if (msgId) seenMessageIds.add(msgId);
    }

    if (msg.tokens && typeof msg.tokens === "object" && !seenMessageIds.has(`${msgId}:tok`)) {
      const cached = Number(msg.tokens.cache?.read || 0) + Number(msg.tokens.cache?.write || 0);
      store.updateAgentTelemetry(agent.id, {
        harness: "opencode",
        tokens: {
          mode: "add",
          input: Number(msg.tokens.input || 0),
          output: Number(msg.tokens.output || 0) + Number(msg.tokens.reasoning || 0),
          cached,
          estimated: false,
          contextLimit: DEFAULT_CONTEXT_LIMIT,
        },
      }, { now: recordAt });
      if (msgId) seenMessageIds.add(`${msgId}:tok`);
    }

    if (msg.error) {
      const errMsg = typeof msg.error === "string"
        ? msg.error
        : msg.error.data?.message || msg.error.name || msg.error.type || "OpenCode error";
      store.failAgent(agent.id, errMsg);
    }

    for (const part of parts) {
      if (!part || typeof part !== "object") continue;
      const partKey = `${part.id || ""}:${part.state?.status || ""}`;
      if (part.id && seenPartIds.has(partKey)) continue;
      if (part.id) seenPartIds.add(partKey);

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
        const files = extractOpenCodeFiles(input);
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
    }

    if (msg.role === "assistant" && msg.finish && msg.finish !== "tool-calls" && msg.finish !== "length") {
      if (msg.finish === "stop" && !msg.error && agent.state === "working") {
        store.completeAgent(agent.id, undefined, recordAt);
      }
    }
    if (msgId) seenMessageIds.add(msgId);
  }

  function scanJsonStorage() {
    const storageDir = path.join(dataDir, "storage");
    const sessionRoot = path.join(storageDir, "session");
    if (!fs.existsSync(sessionRoot)) return;

    for (const file of listJsonFilesRecursive(sessionRoot, [], 3)) {
      const data = safeReadJson(file);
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

  function readJsonSessionMessages(sessionId) {
    const msgDir = path.join(dataDir, "storage", "message", sessionId);
    const partRoot = path.join(dataDir, "storage", "part");
    if (!fs.existsSync(msgDir)) return [];

    const messages = listJsonFilesRecursive(msgDir, [], 1)
      .map((f) => safeReadJson(f))
      .filter((m) => m && m.id);
    messages.sort((a, b) => (a.time?.created || 0) - (b.time?.created || 0));

    return messages.map((msg) => {
      const partDir = path.join(partRoot, msg.id);
      let parts = [];
      if (fs.existsSync(partDir)) {
        parts = listJsonFilesRecursive(partDir, [], 1)
          .map((f) => safeReadJson(f))
          .filter(Boolean)
          .sort((a, b) => (a.time?.start || a.time?.created || 0) - (b.time?.start || b.time?.created || 0));
      } else if (Array.isArray(msg.parts)) {
        parts = msg.parts;
      } else if (Array.isArray(msg.content)) {
        parts = msg.content;
      }
      return { msg, parts };
    });
  }

  function scanSqliteStorage() {
    const dbFile = path.join(dataDir, "opencode.db");
    if (!sqliteClass || !fs.existsSync(dbFile)) return;
    let db;
    try {
      db = new sqliteClass(dbFile, { readOnly: true });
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
    const dbFile = path.join(dataDir, "opencode.db");
    if (!sqliteClass || !fs.existsSync(dbFile)) return [];
    let db;
    try {
      db = new sqliteClass(dbFile, { readOnly: true });
      const msgRows = db
        .prepare("SELECT id, time_created, data FROM message WHERE session_id = ? ORDER BY time_created ASC")
        .all(sessionId);
      const partStmt = db.prepare("SELECT id, data FROM part WHERE message_id = ? ORDER BY rowid ASC");
      return msgRows.map((row) => {
        const parsed = typeof row.data === "string" ? safeParseOrEmpty(row.data) : {};
        const msg = { ...parsed, id: row.id, time: { created: row.time_created, ...(parsed.time || {}) } };
        const parts = partStmt.all(row.id).map((pr) => {
          const pd = typeof pr.data === "string" ? safeParseOrEmpty(pr.data) : {};
          return { ...pd, id: pr.id };
        });
        return { msg, parts };
      });
    } catch {
      return [];
    } finally {
      try {
        db?.close();
      } catch {
        /* ignore */
      }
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
    scanJsonStorage();
    scanSqliteStorage();
    lastIndexBuild = Date.now();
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
    for (const s of targets) {
      const records = s.source === "sqlite"
        ? readSqliteSessionMessages(s.id)
        : readJsonSessionMessages(s.id);
      for (const { msg, parts } of records) {
        applyMessageRecord(s, msg, parts);
      }
    }
  }

  function listRootSessions() {
    rebuildIndex();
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
    rebuildIndex();
    if (sessionId === null || sessionId === "auto") {
      pinnedRootId = null;
      poll();
      return { ok: true, sessionId: activeRootId, pinned: false };
    }
    const info = sessionIndex.get(String(sessionId));
    if (!info || info.parentId) {
      return { ok: false, error: `OpenCode root session not found: ${sessionId}` };
    }
    pinnedRootId = info.id;
    activeRootId = info.id;
    seenPartIds.clear();
    seenMessageIds.clear();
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
    if (!lastIndexBuild || Date.now() - lastIndexBuild > indexTtlMs) {
      rebuildIndex();
    }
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
      seenPartIds.clear();
      seenMessageIds.clear();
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
    if (sqliteClass === undefined) {
      sqliteClass = null;
      loadNodeSqlite().then((cls) => {
        sqliteClass = cls;
        lastIndexBuild = 0;
        poll();
      });
    }
    poll();
    timer = setInterval(poll, pollMs);
    if (typeof timer.unref === "function") timer.unref();
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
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
    applyMessageRecord,
  };
}
