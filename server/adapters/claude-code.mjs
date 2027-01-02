/**
 * Read-only Claude Code JSONL session adapter for Kirby Agents.
 *
 * Scans `<projectsDir>/<project>/<session>.jsonl` (default `~/.claude/projects/`), links
 * `<sessionId>/subagents/<subagent>.jsonl` child transcripts as subagents, tracks tool
 * activity, files touched/edited, exact token usage, and project names.
 *
 * Strictly read-only. Never modifies ~/.claude files.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { classifyToolActivity, extractFilePathsFromToolInput } from "../lifecycle-spec.mjs";
import { drainJsonlTail } from "./jsonl-tail.mjs";
import { startPolling } from "./io.mjs";

const DEFAULT_CONTEXT_LIMIT = 200000;
const VALID_TYPES = new Set(["user", "assistant", "system", "progress", "summary"]);

export function defaultClaudeProjectsDir() {
  return path.join(os.homedir(), ".claude", "projects");
}

function safeParseJson(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

function shortId(prefix, raw) {
  return `${prefix}-${String(raw || Date.now()).replace(/[^a-zA-Z0-9]/g, "").slice(-8)}`;
}

function decodeProjectName(dirName, cwd = "") {
  if (cwd) return path.basename(cwd);
  const cleaned = String(dirName || "").replace(/^-+/, "").split(/[-/\\]/).filter(Boolean);
  return cleaned.at(-1) || String(dirName || "claude");
}

function extractTextFromContent(content) {
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    const parts = [];
    for (const item of content) {
      if (item && typeof item === "object" && item.type === "text" && typeof item.text === "string") {
        parts.push(item.text);
      }
    }
    return parts.join("\n").trim();
  }
  return "";
}

function scanRootFiles(projectsDir) {
  const results = [];
  if (!projectsDir || !fs.existsSync(projectsDir)) return results;

  function walk(dir, depth, projectDirName) {
    if (depth > 3) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "subagents") continue;
        walk(full, depth + 1, depth === 0 ? entry.name : projectDirName);
      } else if (entry.name.endsWith(".jsonl")) {
        results.push({ file: full, projectDirName: projectDirName || path.basename(dir) });
      }
    }
  }

  walk(projectsDir, 0, "");
  return results;
}

function probeClaudeSession(filePath, projectDirName, st) {
  let fd;
  try {
    fd = fs.openSync(filePath, "r");
    const buf = Buffer.alloc(65536);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    const lines = buf.toString("utf8", 0, n).split("\n").filter((l) => l.trim());
    let valid = false;
    let sessionId = path.basename(filePath, ".jsonl");
    let firstPrompt = "";
    let cwd = "";

    for (const line of lines.slice(0, 24)) {
      const rec = safeParseJson(line);
      if (!rec || typeof rec !== "object") continue;
      if (VALID_TYPES.has(rec.type) || typeof rec.sessionId === "string") valid = true;
      if (typeof rec.sessionId === "string" && rec.sessionId) sessionId = rec.sessionId;
      if (!cwd && typeof rec.cwd === "string") cwd = rec.cwd;
      if (!firstPrompt && rec.type === "user" && !rec.isMeta) {
        const text = extractTextFromContent(rec.message?.content ?? rec.content);
        if (text) firstPrompt = text.replace(/\s+/g, " ").slice(0, 72);
      }
    }

    if (!valid) return null;
    const project = decodeProjectName(projectDirName, cwd);
    return {
      id: sessionId,
      file: filePath,
      project,
      cwd,
      mtime: st.mtimeMs,
      label: firstPrompt ? `${project}: ${firstPrompt}` : `${project} (${sessionId.slice(-6)})`,
      harness: "claude-code",
    };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch { /* ignore */ }
    }
  }
}

export function createClaudeCodeAdapter({
  store = undefined,
  projectsDir = defaultClaudeProjectsDir(),
  pollMs = 900,
  indexTtlMs = 5000,
  now = Date.now,
} = {}) {
  let currentSessionId = null;
  let currentMeta = null;
  let pinned = false;
  let timer = null;
  const fileOffsets = new Map(); // filePath -> JSONL cursor
  const metadataByFile = new Map();
  let indexedSessions = [];
  let indexedAt = null;

  function listRootSessions({ refresh = false } = {}) {
    const time = now();
    if (refresh || indexedAt === null || time < indexedAt || time - indexedAt >= indexTtlMs) {
      const present = new Set();
      const sessions = [];
      for (const { file, projectDirName } of scanRootFiles(projectsDir)) {
        let st;
        try {
          st = fs.statSync(file);
        } catch {
          continue;
        }
        present.add(file);
        const revision = `${st.dev}:${st.ino}:${st.size}:${st.mtimeMs}:${st.ctimeMs}`;
        let cached = metadataByFile.get(file);
        if (!cached || cached.revision !== revision || cached.projectDirName !== projectDirName) {
          const info = probeClaudeSession(file, projectDirName, st);
          cached = { revision, projectDirName, info };
          // Retry failed or incomplete probes on the next discovery.
          if (info) metadataByFile.set(file, cached);
          else metadataByFile.delete(file);
        }
        if (cached.info) sessions.push(cached.info);
      }
      for (const file of metadataByFile.keys()) {
        if (!present.has(file)) metadataByFile.delete(file);
      }
      indexedSessions = sessions.sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
      indexedAt = time;
    }
    return indexedSessions.map((info) => ({ ...info, active: info.id === currentSessionId }));
  }

  function processRecord(rec, localId, workerId, agentName, meta, filePath) {
    if (!rec || typeof rec !== "object") return;
    if (!VALID_TYPES.has(rec.type) && typeof rec.sessionId !== "string") return;

    const project = meta.project || decodeProjectName("", rec.cwd || "");
    const agent = store.findAgentByThreadId(workerId) ?? store.spawnAgent({
      id: localId,
      name: agentName,
      threadId: workerId,
      harness: "claude-code",
      project,
      task: agentName,
      sessionPath: filePath,
      resumeCommand: `claude --resume ${meta.id}`,
      tokens: { contextLimit: DEFAULT_CONTEXT_LIMIT },
    });
    const agentId = agent.id;

    if (rec.type === "user" && !rec.isMeta) {
      const text = extractTextFromContent(rec.message?.content ?? rec.content);
      if (text) {
        store.updateTask(agentId, text.slice(0, 400));
        store.updateAgentTelemetry(agentId, { activity: "thinking", harness: "claude-code", project });
      }
      return;
    }

    if (rec.type === "assistant") {
      const msg = rec.message && typeof rec.message === "object" ? rec.message : rec;
      if (msg.model) store.updateAgentTelemetry(agentId, { model: msg.model });
      const usage = msg.usage;
      if (usage && typeof usage === "object") {
        const input = Number(usage.input_tokens || 0);
        const output = Number(usage.output_tokens || 0);
        const cached = Number(usage.cache_read_input_tokens || 0) + Number(usage.cache_creation_input_tokens || 0);
        if (input || output || cached) {
          store.updateAgentTelemetry(agentId, {
            harness: "claude-code",
            project,
            tokens: { mode: "add", input, output, cached, contextLimit: DEFAULT_CONTEXT_LIMIT },
          });
        }
      }

      const content = Array.isArray(msg.content) ? msg.content : [];
      for (const block of content) {
        if (!block || typeof block !== "object") continue;
        if (block.type === "text" && typeof block.text === "string" && block.text.trim()) {
          store.pushAgentText(agentId, block.text, { source: "claude-assistant" });
        } else if (block.type === "tool_use" && block.name) {
          const toolName = String(block.name);
          const inputObj = block.input && typeof block.input === "object" ? block.input : {};
          const activity = classifyToolActivity(toolName);
          const files = extractFilePathsFromToolInput(toolName, inputObj);
          store.updateAgentTelemetry(agentId, {
            harness: "claude-code",
            project,
            activity,
            lastTool: files.length > 0 ? `${toolName} ${files[0]}` : toolName,
            files,
            editing: activity === "editing",
          });

          if ((toolName === "Task" || toolName === "Agent") && block.id) {
            const subId = shortId("cc-sub", block.id);
            const subName = String(inputObj.description || inputObj.subagent_type || `Subagent ${subId.slice(-4)}`).slice(0, 60);
            store.spawnAgent({
              id: subId,
              name: subName,
              threadId: `tool:${workerId}:${block.id}`,
              harness: "claude-code",
              project,
              task: String(inputObj.prompt || inputObj.description || subName).slice(0, 400),
              sessionPath: filePath,
              resumeCommand: `claude --resume ${meta.id}`,
              tokens: { contextLimit: DEFAULT_CONTEXT_LIMIT },
            });
          }
        }
      }
      return;
    }

    if (rec.type === "system" && rec.subtype === "turn_end") {
      if (rec.error) {
        store.failAgent(agentId, String(rec.error), Date.parse(rec.timestamp));
      } else {
        store.completeAgent(agentId, String(rec.summary || "Turn finished"), Date.parse(rec.timestamp));
      }
    }
  }

  function tailFile(filePath, localId, workerId, agentName, meta) {
    let cursor = fileOffsets.get(filePath);
    if (!cursor) {
      cursor = {};
      fileOffsets.set(filePath, cursor);
    }
    let lines;
    try {
      lines = drainJsonlTail(filePath, cursor, { consumeFinal: false });
    } catch {
      return;
    }
    for (const line of lines) {
      const rec = safeParseJson(line);
      if (rec) processRecord(rec, localId, workerId, agentName, meta, filePath);
    }
  }

  function discoverSubagentFiles(rootFile, sessionId) {
    const subDir = path.join(path.dirname(rootFile), sessionId, "subagents");
    if (!fs.existsSync(subDir)) return [];
    try {
      return fs.readdirSync(subDir)
        .filter((f) => f.endsWith(".jsonl"))
        .map((f) => path.join(subDir, f));
    } catch {
      return [];
    }
  }

  function selectRootSession(sessionId) {
    let target = listRootSessions().find((s) => s.id === sessionId);
    // Explicit selection may refer to a session created or removed since the last discovery.
    if (!target || !fs.existsSync(target.file)) {
      target = listRootSessions({ refresh: true }).find((s) => s.id === sessionId);
    }
    if (!target) return { ok: false, error: `Claude Code session not found: ${sessionId}` };
    pinned = true;
    currentSessionId = target.id;
    currentMeta = target;
    fileOffsets.clear();    store.resetSession({
      sessionId: target.id,
      sessionLabel: target.label,
      sessionActive: true,
      demo: false,
      replay: null,
    });
    pollCurrent();
    return { ok: true, sessionId: target.id, label: target.label };
  }

  function pollCurrent() {
    if (!currentMeta) return;
    const rootAgentId = shortId("cc", currentMeta.id);
    tailFile(currentMeta.file, rootAgentId, currentMeta.id, currentMeta.project || "Claude Code", currentMeta);
    for (const subFile of discoverSubagentFiles(currentMeta.file, currentMeta.id)) {
      const subBase = path.basename(subFile, ".jsonl");
      const workerId = subBase.replace(/^agent-/, "");
      tailFile(subFile, shortId("cc-sub", subBase), workerId, `${currentMeta.project}: ${subBase.slice(-6)}`, currentMeta);
    }
  }

  function poll() {
    if (!pinned) {
      const sessions = listRootSessions();
      if (sessions.length === 0) return;
      if (sessions[0].id !== currentSessionId) {
        currentSessionId = sessions[0].id;
        currentMeta = sessions[0];
        fileOffsets.clear();        store.resetSession({
          sessionId: currentMeta.id,
          sessionLabel: currentMeta.label,
          sessionActive: true,
          demo: false,
          replay: null,
        });
      }
    }
    pollCurrent();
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
    listRootSessions,
    selectRootSession,
    getCurrentSessionId: () => currentSessionId,
    poll,
    start,
    stop,
  };
}
