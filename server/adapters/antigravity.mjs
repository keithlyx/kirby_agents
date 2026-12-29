/**
 * Read-only Antigravity (agy / IDE) transcript.jsonl session indexer & live tailer.
 *
 * Discovers conversations under:
 *   - ~/.gemini/antigravity-cli/brain/<convId>/.system_generated/logs/transcript.jsonl
 *   - ~/.gemini/antigravity/brain/<convId>/.system_generated/logs/transcript.jsonl
 *   - ~/.gemini/antigravity-ide/brain/<convId>/.system_generated/logs/transcript.jsonl
 *   - ~/.gemini/jetski/brain/.../<convId>/.system_generated/logs/transcript.jsonl
 *   - Any flat/nested custom dir passed via --antigravity-dir
 *
 * Strictly read-only. Never modifies ~/.gemini files.
 * Validates `step_index` on parsed JSONL lines so foreign logs are never misclaimed.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { classifyToolActivity } from "../lifecycle-spec.mjs";

const MAX_SCAN_DEPTH = 6;
const DEFAULT_CONTEXT_LIMIT = 200000;

function safeParseJson(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

export function defaultAntigravityRoots() {
  const gemini = path.join(os.homedir(), ".gemini");
  return [
    path.join(gemini, "antigravity-cli", "brain"),
    path.join(gemini, "antigravity", "brain"),
    path.join(gemini, "antigravity-ide", "brain"),
    path.join(gemini, "jetski", "brain"),
  ];
}

export function unwrapUserRequest(content) {
  if (typeof content !== "string") return "";
  const match = /<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i.exec(content);
  const raw = match ? match[1] : content;
  return raw
    .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, "")
    .replace(/<USER_SETTINGS_CHANGE>[\s\S]*?<\/USER_SETTINGS_CHANGE>/gi, "")
    .replace(/\r/g, "")
    .trim();
}

export function extractAntigravityFiles(toolName, args) {
  if (!args || typeof args !== "object") return [];
  const candidates = [
    args.TargetFile,
    args.AbsolutePath,
    args.path,
    args.filePath,
    args.File,
    args.SearchPath,
  ];
  const files = [];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim()) {
      files.push(c.trim());
    }
  }
  if (toolName === "run_command" && typeof args.CommandLine === "string") {
    return [];
  }
  return files;
}

export function shortConvId(convId) {
  return "agv-" + String(convId || Date.now()).replace(/[^a-zA-Z0-9]/g, "").slice(-8);
}

function conversationIdFromPath(filePath) {
  const parts = filePath.replaceAll("\\", "/").split("/");
  const sysIdx = parts.lastIndexOf(".system_generated");
  if (sysIdx > 0) return parts[sysIdx - 1];
  return path.basename(path.dirname(filePath)) || path.basename(filePath, ".jsonl");
}

function findTranscriptFiles(rootDir, out = [], depth = 0) {
  if (!rootDir || depth > MAX_SCAN_DEPTH || !fs.existsSync(rootDir)) return out;
  let entries = [];
  try {
    entries = fs.readdirSync(rootDir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      findTranscriptFiles(full, out, depth + 1);
    } else if (entry.name === "transcript.jsonl") {
      out.push(full);
    }
  }
  return out;
}

function probeAntigravityTranscript(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, "r");
    const buf = Buffer.alloc(65536);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    const lines = buf.toString("utf8", 0, n).split("\n").filter((l) => l.trim());
    let valid = false;
    let firstPrompt = "";
    let createdAt = 0;

    for (const line of lines.slice(0, 12)) {
      const rec = safeParseJson(line);
      if (!rec || typeof rec !== "object") continue;
      if (typeof rec.step_index === "number") valid = true;
      if (!createdAt && rec.created_at) {
        const ts = new Date(rec.created_at).getTime();
        if (Number.isFinite(ts)) createdAt = ts;
      }
      if (!firstPrompt && rec.type === "USER_INPUT") {
        firstPrompt = unwrapUserRequest(rec.content).split("\n")[0].slice(0, 72);
      }
    }
    if (!valid) return null;
    const convId = conversationIdFromPath(filePath);
    const title = firstPrompt || `Antigravity ${convId.slice(-8)}`;
    return {
      id: convId,
      title,
      label: `[Antigravity] ${title}`,
      createdAt,
    };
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

export function createAntigravityAdapter({
  store,
  roots = defaultAntigravityRoots(),
  pollMs = 900,
  indexTtlMs = 5000,
} = {}) {
  const fileOffsets = new Map();
  const sessionIndex = new Map(); // convId -> { id, file, title, label, mtime, createdAt }
  const spawnedSubagents = new Map(); // `${convId}:${name}` -> agentId
  let activeId = null;
  let activeFile = null;
  let pinnedId = null;
  let lastIndexBuild = 0;
  let timer = null;
  let subSeq = 0;

  function ensureRootAgent(info) {
    const agentId = shortConvId(info.id);
    let agent = store.findAgentByThreadId(info.id);
    if (!agent) {
      agent = store.spawnAgent({
        id: agentId,
        name: "Antigravity",
        threadId: info.id,
        task: info.title || "Antigravity session",
        state: "working",
        activity: "thinking",
        harness: "antigravity",
        sessionPath: info.file,
        resumeCommand: `agy --conversation ${info.id}`,
        text: "Monitoring Antigravity transcript...",
        spawnedAt: info.createdAt || Date.now(),
        tokens: { input: 0, output: 0, cached: 0, total: 0, contextLimit: DEFAULT_CONTEXT_LIMIT, estimated: true },
      });
    }
    return agent;
  }

  function processTranscriptLine(info, line) {
    const rec = safeParseJson(line);
    if (!rec || typeof rec !== "object" || typeof rec.step_index !== "number") return;

    const agent = ensureRootAgent(info);
    const ts = rec.created_at ? new Date(rec.created_at).getTime() : Date.now();
    const recordAt = Number.isFinite(ts) ? ts : Date.now();
    const truncated = Array.isArray(rec.truncated_fields) && rec.truncated_fields.length > 0;
    const estContentTokens = typeof rec.content === "string" ? Math.ceil(rec.content.length / 4) : 0;

    if (rec.type === "USER_INPUT") {
      const prompt = unwrapUserRequest(rec.content);
      if (prompt) {
        store.updateTask(agent.id, prompt.slice(0, 200));
        store.updateAgentTelemetry(agent.id, {
          harness: "antigravity",
          activity: "thinking",
          tokens: { mode: "add", input: Math.ceil(prompt.length / 4), output: 0, cached: 0, estimated: true },
        }, { now: recordAt });
      }
      return;
    }

    if (rec.type === "PLANNER_RESPONSE") {
      const thinkTokens = typeof rec.thinking === "string" ? Math.ceil(rec.thinking.length / 4) : 0;
      const calls = Array.isArray(rec.tool_calls) ? rec.tool_calls : [];
      const touched = [];
      let nextActivity = calls.length > 0 ? "running" : "thinking";
      let lastTool = "";

      for (const call of calls) {
        const name = String(call?.name || call?.tool || "");
        const args = call?.args && typeof call.args === "object" ? call.args : {};
        if (name) {
          nextActivity = classifyToolActivity(name);
          lastTool = name;
          touched.push(...extractAntigravityFiles(name, args));
        }

        if (name === "invoke_subagent" && Array.isArray(args.Subagents)) {
          for (const sub of args.Subagents) {
            const subName = String(sub?.Role || sub?.TypeName || `Subagent #${++subSeq}`);
            const subKey = `${info.id}:${subName}`;
            if (!spawnedSubagents.has(subKey)) {
              const sid = `agv-sub-${shortConvId(`${info.id}${subKey}`).slice(-6)}-${++subSeq}`;
              spawnedSubagents.set(subKey, sid);
              store.spawnAgent({
                id: sid,
                name: subName,
                threadId: subKey,
                task: String(sub?.Prompt || subName).slice(0, 200),
                state: "working",
                activity: "thinking",
                harness: "antigravity",
                sessionPath: info.file,
                resumeCommand: `agy --conversation ${info.id}`,
                text: `Spawned ${sub?.TypeName || "subagent"}…`,
                spawnedAt: recordAt,
                tokens: { input: 0, output: 0, cached: 0, total: 0, contextLimit: DEFAULT_CONTEXT_LIMIT, estimated: true },
              });
            }
          }
        }
      }

      if (typeof rec.content === "string" && rec.content.trim()) {
        store.pushAgentText(agent.id, rec.content.trim(), { at: recordAt, source: "antigravity_response" });
      }

      const tokenPatch = {
        mode: "add",
        input: 0,
        output: estContentTokens + thinkTokens,
        cached: 0,
        estimated: true,
        contextLimit: DEFAULT_CONTEXT_LIMIT,
      };
      if (rec.tokens && typeof rec.tokens === "object") {
        tokenPatch.mode = "set";
        tokenPatch.input = rec.tokens.input;
        tokenPatch.output = rec.tokens.output;
        tokenPatch.cached = rec.tokens.cached || 0;
        tokenPatch.estimated = false;
      }

      store.updateAgentTelemetry(agent.id, {
        harness: "antigravity",
        activity: nextActivity,
        lastTool,
        files: touched,
        tokens: tokenPatch,
      }, { now: recordAt });
      return;
    }

    // Tool result steps (RUN_COMMAND, VIEW_FILE, LIST_DIRECTORY, GREP_SEARCH, CODE_ACTION, etc.)
    const toolType = String(rec.type || "").toLowerCase();
    const activity = classifyToolActivity(toolType);
    const status = String(rec.status || "").toUpperCase();
    const snippet = typeof rec.content === "string"
      ? rec.content.trim().split("\n")[0].slice(0, 140)
      : "";

    if (estContentTokens > 0) {
      store.updateAgentTelemetry(agent.id, {
        harness: "antigravity",
        activity: status === "ERROR" ? "error" : activity,
        lastTool: truncated ? `${toolType} (truncated)` : toolType,
        tokens: { mode: "add", input: estContentTokens, output: 0, cached: 0, estimated: true },
      }, { now: recordAt });
    }

    if (status === "ERROR") {
      store.failAgent(agent.id, snippet || `${toolType} failed`);
    } else if (truncated && snippet) {
      store.pushAgentText(agent.id, `[truncated] ${snippet}`, { at: recordAt, source: `antigravity_${toolType}` });
    } else if (rec.type === "SYSTEM_MESSAGE" && snippet) {
      store.pushAgentText(agent.id, snippet, { at: recordAt, source: "antigravity_system" });
    }
  }

  function readNewLines(file) {
    let stat;
    try {
      stat = fs.statSync(file);
    } catch {
      return [];
    }
    let off = fileOffsets.get(file);
    if (off == null || stat.size < off) off = 0;
    if (stat.size === off) return [];

    let fd;
    let buf;
    try {
      fd = fs.openSync(file, "r");
      const len = stat.size - off;
      buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, off);
    } catch {
      return [];
    } finally {
      if (fd !== undefined) {
        try {
          fs.closeSync(fd);
        } catch {
          /* ignore */
        }
      }
    }

    const raw = buf.toString("utf8");
    const endsWithNewline = raw.endsWith("\n");
    const parts = raw.split("\n");
    let nextOffset = stat.size;
    if (!endsWithNewline && parts.length > 0) {
      const trailing = parts[parts.length - 1];
      if (trailing.trim() && !safeParseJson(trailing)) {
        nextOffset -= Buffer.byteLength(trailing, "utf8");
        parts.pop();
      }
    }
    fileOffsets.set(file, nextOffset);
    return parts.filter((l) => l.trim());
  }

  function rebuildIndex() {
    const seen = new Set();
    const rootList = Array.isArray(roots) ? roots : [roots];
    for (const root of rootList) {
      for (const file of findTranscriptFiles(root)) {
        let mtime = 0;
        try {
          mtime = fs.statSync(file).mtimeMs;
        } catch {
          continue;
        }
        const convId = conversationIdFromPath(file);
        seen.add(convId);
        const existing = sessionIndex.get(convId);
        if (existing && existing.file === file && existing.mtime === mtime) continue;
        const meta = probeAntigravityTranscript(file);
        if (!meta) continue;
        sessionIndex.set(meta.id, { ...meta, file, mtime });
      }
    }
    for (const id of sessionIndex.keys()) {
      if (!seen.has(id)) sessionIndex.delete(id);
    }
    lastIndexBuild = Date.now();
  }

  function tailActive() {
    if (!activeId || !activeFile) return;
    const info = sessionIndex.get(activeId);
    if (!info) return;
    for (const line of readNewLines(info.file)) {
      processTranscriptLine(info, line);
    }
  }

  function listRootSessions() {
    rebuildIndex();
    const list = [];
    for (const info of sessionIndex.values()) {
      list.push({
        id: info.id,
        label: info.label,
        harness: "antigravity",
        file: info.file,
        mtime: info.mtime,
        active: info.id === activeId,
      });
    }
    list.sort((a, b) => b.mtime - a.mtime);
    return list;
  }

  function selectRootSession(sessionId, { reset = true } = {}) {
    rebuildIndex();
    if (sessionId === null || sessionId === "auto") {
      pinnedId = null;
      poll();
      return { ok: true, sessionId: activeId, pinned: false };
    }
    const info = sessionIndex.get(String(sessionId));
    if (!info) {
      return { ok: false, error: `Antigravity session not found: ${sessionId}` };
    }
    pinnedId = info.id;
    activeId = info.id;
    activeFile = info.file;
    fileOffsets.clear();
    spawnedSubagents.clear();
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
    if (pinnedId && sessionIndex.has(pinnedId)) {
      target = sessionIndex.get(pinnedId);
    } else {
      for (const info of sessionIndex.values()) {
        if (!target || info.mtime > target.mtime) target = info;
      }
    }
    if (target && target.file !== activeFile) {
      const switching = activeFile !== null;
      activeId = target.id;
      activeFile = target.file;
      fileOffsets.clear();
      spawnedSubagents.clear();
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
    harness: "antigravity",
    start,
    stop,
    poll,
    rebuildIndex,
    listRootSessions,
    selectRootSession,
    getCurrentSessionId: () => activeId,
    processTranscriptLine,
  };
}
