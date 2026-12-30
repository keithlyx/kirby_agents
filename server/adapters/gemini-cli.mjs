/**
 * Read-only Gemini CLI JSON session adapter for Kirby Agents.
 *
 * Discovers `<rootDir>/<project>/chats/session-<id>.json` (and flat `session-<id>.json` in
 * custom dirs), parsing prompts, responses, toolCalls, files touched/edited,
 * and token metrics.
 *
 * Strictly read-only. Never modifies ~/.gemini files.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { classifyToolActivity, extractFilePathsFromToolInput } from "../lifecycle-spec.mjs";

const DEFAULT_CONTEXT_LIMIT = 1000000;

export function defaultGeminiChatsRoot() {
  return path.join(os.homedir(), ".gemini", "tmp");
}

function safeParseJsonFile(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function shortId(raw) {
  return `gem-${String(raw || Date.now()).replace(/[^a-zA-Z0-9]/g, "").slice(-8)}`;
}

function scanSessionFiles(rootDir, out = [], depth = 0) {
  if (!rootDir || depth > 4 || !fs.existsSync(rootDir)) return out;
  let entries = [];
  try {
    entries = fs.readdirSync(rootDir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      scanSessionFiles(full, out, depth + 1);
    } else if (/^session-.*\.json$/i.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function extractMessageText(content) {
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === "string" ? part : part?.text || ""))
      .join("\n")
      .trim();
  }
  return "";
}

function probeGeminiSession(filePath) {
  const data = safeParseJsonFile(filePath);
  if (!data || typeof data !== "object" || !data.sessionId || !Array.isArray(data.messages)) {
    return null;
  }
  let st;
  try {
    st = fs.statSync(filePath);
  } catch {
    return null;
  }
  const firstUser = data.messages.find((m) => m && m.type === "user");
  const promptText = firstUser ? extractMessageText(firstUser.content).replace(/\s+/g, " ").slice(0, 72) : "";
  const parentName = path.basename(path.dirname(filePath));
  const project = parentName === "chats" ? path.basename(path.dirname(path.dirname(filePath))) : parentName;
  const label = promptText ? `${project}: ${promptText}` : `${project} (${String(data.sessionId).slice(-6)})`;
  return {
    id: String(data.sessionId),
    file: filePath,
    project,
    mtime: st.mtimeMs,
    label,
    harness: "gemini-cli",
    data,
  };
}

export function createGeminiCliAdapter({
  store,
  rootDir = defaultGeminiChatsRoot(),
  pollMs = 900,
} = {}) {
  let currentSessionId = null;
  let currentMeta = null;
  let pinned = false;
  let timer = null;
  const processedCounts = new Map(); // sessionId -> message count processed
  const lastMtimes = new Map();

  function listRootSessions() {
    const files = scanSessionFiles(rootDir);
    const sessions = [];
    for (const f of files) {
      const info = probeGeminiSession(f);
      if (info) {
        const { data: _ignored, ...rest } = info;
        sessions.push({ ...rest, active: rest.id === currentSessionId });
      }
    }
    sessions.sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
    return sessions;
  }

  function applySessionFile(meta) {
    let st;
    try {
      st = fs.statSync(meta.file);
    } catch {
      return;
    }
    const prevMtime = lastMtimes.get(meta.id) || 0;
    if (st.mtimeMs === prevMtime && processedCounts.has(meta.id)) return;
    lastMtimes.set(meta.id, st.mtimeMs);

    const data = safeParseJsonFile(meta.file);
    if (!data || !Array.isArray(data.messages)) return;

    const agentId = shortId(meta.id);
    if (!store.getAgent(agentId)) {
      store.spawnAgent({
        id: agentId,
        name: meta.project || "Gemini CLI",
        threadId: meta.id,
        harness: "gemini-cli",
        project: meta.project || "",
        task: meta.label,
        sessionPath: meta.file,
        resumeCommand: `gemini --resume ${meta.id}`,
        tokens: { contextLimit: DEFAULT_CONTEXT_LIMIT },
      });
    }

    const startIdx = processedCounts.get(meta.id) || 0;
    const msgs = data.messages;
    if (msgs.length < startIdx) processedCounts.set(meta.id, 0);
    const fromIdx = msgs.length < startIdx ? 0 : startIdx;

    let totalIn = 0;
    let totalOut = 0;
    let totalCached = 0;
    let totalAll = 0;
    let sawTokens = false;

    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      if (!m || typeof m !== "object") continue;
      if (m.tokens && typeof m.tokens === "object") {
        sawTokens = true;
        totalIn += Number(m.tokens.input || 0);
        totalOut += Number(m.tokens.output || 0);
        totalCached += Number(m.tokens.cached || 0);
        totalAll += Number(m.tokens.total || 0);
      }

      if (i < fromIdx) continue;

      if (m.type === "user") {
        const text = extractMessageText(m.content);
        if (text) {
          store.updateTask(agentId, text.slice(0, 400));
          store.updateAgentTelemetry(agentId, { harness: "gemini-cli", project: meta.project, activity: "thinking" });
        }
      } else if (m.type === "gemini") {
        const text = extractMessageText(m.content);
        if (text) store.pushAgentText(agentId, text, { source: "gemini-cli" });
        const calls = Array.isArray(m.toolCalls) ? m.toolCalls : [];
        for (const tc of calls) {
          if (!tc || typeof tc !== "object") continue;
          const toolName = String(tc.name || "");
          const activity = classifyToolActivity(toolName);
          const files = extractFilePathsFromToolInput(toolName, tc.args || {});
          store.updateAgentTelemetry(agentId, {
            harness: "gemini-cli",
            project: meta.project,
            activity,
            lastTool: files.length > 0 ? `${toolName} ${files[0]}` : toolName,
            files,
            editing: activity === "editing",
          });
          if (String(tc.status || "").toLowerCase() === "error" && tc.result) {
            store.pushAgentText(agentId, `${toolName} error: ${String(tc.result).slice(0, 200)}`, { source: "gemini-tool" });
          }
        }
      } else if (m.type === "error") {
        store.failAgent(agentId, extractMessageText(m.content) || "Gemini CLI error");
      }
    }

    if (sawTokens) {
      store.updateAgentTelemetry(agentId, {
        harness: "gemini-cli",
        project: meta.project,
        tokens: {
          input: totalIn,
          output: totalOut,
          cached: totalCached,
          total: Math.max(totalAll, totalIn + totalOut),
          contextLimit: DEFAULT_CONTEXT_LIMIT,
        },
      });
    }

    processedCounts.set(meta.id, msgs.length);
  }

  function selectRootSession(sessionId) {
    const sessions = listRootSessions();
    const target = sessions.find((s) => s.id === sessionId);
    if (!target) return { ok: false, error: `Gemini CLI session not found: ${sessionId}` };
    pinned = true;
    currentSessionId = target.id;
    currentMeta = target;
    processedCounts.delete(target.id);
    lastMtimes.delete(target.id);
    store.resetSession({
      sessionId: target.id,
      sessionLabel: target.label,
      sessionActive: true,
      demo: false,
      replay: null,
    });
    applySessionFile(target);
    return { ok: true, sessionId: target.id, label: target.label };
  }

  function poll() {
    if (!pinned) {
      const sessions = listRootSessions();
      if (sessions.length === 0) return;
      if (sessions[0].id !== currentSessionId) {
        currentSessionId = sessions[0].id;
        currentMeta = sessions[0];
        processedCounts.delete(currentMeta.id);
        lastMtimes.delete(currentMeta.id);
        store.resetSession({
          sessionId: currentMeta.id,
          sessionLabel: currentMeta.label,
          sessionActive: true,
          demo: false,
          replay: null,
        });
      }
    }
    if (currentMeta) applySessionFile(currentMeta);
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
    listRootSessions,
    selectRootSession,
    getCurrentSessionId: () => currentSessionId,
    poll,
    start,
    stop,
  };
}
