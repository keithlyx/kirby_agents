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
import { readJsonFile, startPolling } from "./io.mjs";

const DEFAULT_CONTEXT_LIMIT = 1000000;

export function defaultGeminiChatsRoot() {
  return path.join(os.homedir(), ".gemini", "tmp");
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

function fileRevision(filePath) {
  try {
    const st = fs.statSync(filePath);
    if (!st.isFile()) return null;
    return { key: [st.dev, st.ino, st.size, st.mtimeMs, st.ctimeMs].join(":"), mtime: st.mtimeMs };
  } catch {
    return null;
  }
}

function probeGeminiSession(filePath, revision, data) {
  if (!data || typeof data !== "object" || !data.sessionId || !Array.isArray(data.messages)) {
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
    mtime: revision.mtime,
    label,
    harness: "gemini-cli",
  };
}

export function createGeminiCliAdapter({
  store = undefined,
  rootDir = defaultGeminiChatsRoot(),
  pollMs = 900,
  indexTtlMs = 5000,
  now = () => Date.now(),
} = {}) {
  let currentSessionId = null;
  let currentMeta = null;
  let pinned = false;
  let timer = null;
  let lastIndexBuild = null;
  let pendingSnapshot = null;
  const index = new Map(); // file -> { revision, meta }
  let records = new Map(); // message identity -> revision and emitted fields
  let totals = { input: 0, output: 0, cached: 0, total: 0 };

  function remember(file, revision, data) {
    const meta = probeGeminiSession(file, revision, data);
    if (meta) index.set(file, { revision: revision.key, meta });
    return meta;
  }

  function refreshIndex() {
    const time = now();
    if (lastIndexBuild !== null && time >= lastIndexBuild && time - lastIndexBuild < indexTtlMs) return;
    const seen = new Set();
    pendingSnapshot = null;
    for (const file of scanSessionFiles(rootDir)) {
      seen.add(file);
      const revision = fileRevision(file);
      if (!revision) { index.delete(file); continue; }
      if (index.get(file)?.revision === revision.key) continue;
      const data = readJsonFile(file);
      const meta = remember(file, revision, data);
      if (!meta) { index.delete(file); continue; }
      // Keep at most one parsed snapshot for the immediately selected file.
      if (!pendingSnapshot || revision.mtime > pendingSnapshot.mtime || file === currentMeta?.file) {
        pendingSnapshot = { file, revision: revision.key, mtime: revision.mtime, data };
      }
    }
    for (const file of index.keys()) if (!seen.has(file)) index.delete(file);
    lastIndexBuild = time;
  }

  function listRootSessions() {
    refreshIndex();
    return [...index.values()]
      .map(({ meta }) => ({ ...meta, active: meta.id === currentSessionId }))
      .sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
  }

  function resetCursor() {
    records = new Map();
    totals = { input: 0, output: 0, cached: 0, total: 0 };
    lastAppliedRevision = null;
  }
  let lastAppliedRevision = null;

  function tokenContribution(message) {
    const tokens = message.tokens;
    if (!tokens || typeof tokens !== "object") return { input: 0, output: 0, cached: 0, total: 0 };
    const number = (value) => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
    return { input: number(tokens.input), output: number(tokens.output), cached: number(tokens.cached), total: number(tokens.total) };
  }

  function adjustTokens(previous, next) {
    for (const key of Object.keys(totals)) totals[key] += (next?.[key] || 0) - (previous?.[key] || 0);
  }

  function applySessionFile(meta) {
    const revision = fileRevision(meta.file);
    if (!revision || revision.key === lastAppliedRevision) return;
    let data;
    if (pendingSnapshot?.file === meta.file && pendingSnapshot.revision === revision.key) {
      data = pendingSnapshot.data;
      pendingSnapshot = null;
    } else {
      data = readJsonFile(meta.file);
    }
    // Failed or partial writes must be retried even when the stat is unchanged.
    if (!data || String(data.sessionId) !== meta.id || !Array.isArray(data.messages)) return;
    const updatedMeta = remember(meta.file, revision, data);
    if (updatedMeta) currentMeta = { ...updatedMeta, active: true };

    const agent = store.findAgentByThreadId(meta.id) ?? store.spawnAgent({
      id: shortId(meta.id),
      name: meta.project || "Gemini CLI",
      threadId: meta.id,
      harness: "gemini-cli",
      model: data.model,
      project: meta.project || "",
      task: meta.label,
      sessionPath: meta.file,
      resumeCommand: "gemini --resume " + meta.id,
      tokens: { contextLimit: DEFAULT_CONTEXT_LIMIT },
    });
    const agentId = agent.id;
    if (!agent.model && data.model) store.updateAgentTelemetry(agentId, { model: data.model });
    const nextRecords = new Map();
    const seenIds = new Set();
    let tokensChanged = false;
    let sawTokens = false;
    for (let i = 0; i < data.messages.length; i++) {
      const m = data.messages[i];
      if (!m || typeof m !== "object") continue;
      const id = m.id == null ? null : String(m.id);
      const key = id !== null && !seenIds.has(id) ? "id:" + id : "index:" + i;
      if (id !== null) seenIds.add(id);
      const previous = records.get(key);
      const revisionKey = JSON.stringify(m);
      if (previous?.revision === revisionKey) {
        nextRecords.set(key, previous);
        if (m.tokens && typeof m.tokens === "object") sawTokens = true;
        continue;
      }
      if (m.type === "gemini" && m.model) store.updateAgentTelemetry(agentId, { model: m.model });
      const contribution = tokenContribution(m);
      if (m.tokens && typeof m.tokens === "object") sawTokens = true;
      if (Object.keys(totals).some((field) => (previous?.contribution[field] || 0) !== contribution[field])) {
        adjustTokens(previous?.contribution, contribution);
        tokensChanged = true;
      }
      const sameType = previous?.type === m.type;
      const text = extractMessageText(m.content);
      const calls = new Map();
      if (m.type === "user" && text && (!sameType || previous.text !== text)) {
        store.updateTask(agentId, text.slice(0, 400));
        store.updateAgentTelemetry(agentId, { harness: "gemini-cli", project: meta.project, activity: "thinking" });
      } else if (m.type === "gemini") {
        if (text && (!sameType || previous.text !== text)) store.pushAgentText(agentId, text, { source: "gemini-cli" });
        const toolCalls = Array.isArray(m.toolCalls) ? m.toolCalls : [];
        for (let j = 0; j < toolCalls.length; j++) {
          const tc = toolCalls[j];
          if (!tc || typeof tc !== "object") continue;
          const callKey = tc.id == null ? "index:" + j : "id:" + String(tc.id);
          const callRevision = JSON.stringify(tc);
          const oldCall = sameType ? previous.calls.get(callKey) : null;
          if (oldCall?.revision === callRevision) { calls.set(callKey, oldCall); continue; }
          const toolName = String(tc.name || "");
          const activity = classifyToolActivity(toolName);
          const files = extractFilePathsFromToolInput(toolName, tc.args || {});
          store.updateAgentTelemetry(agentId, {
            harness: "gemini-cli",
            project: meta.project,
            activity,
            lastTool: files.length > 0 ? toolName + " " + files[0] : toolName,
            files,
            editing: activity === "editing",
          });
          const error = String(tc.status || "").toLowerCase() === "error" && tc.result
            ? toolName + " error: " + String(tc.result).slice(0, 200) : "";
          if (error && error !== oldCall?.error) store.pushAgentText(agentId, error, { source: "gemini-tool" });
          calls.set(callKey, { revision: callRevision, error });
        }
      } else if (m.type === "error" && (!sameType || previous.text !== text)) {
        store.failAgent(agentId, text || "Gemini CLI error");
      }
      nextRecords.set(key, { revision: revisionKey, type: m.type, text, calls, contribution });
    }
    // Removing records also covers truncation, replacement and reordered IDs.
    for (const [key, previous] of records) {
      if (!nextRecords.has(key)) {
        if (Object.values(previous.contribution).some(Boolean)) tokensChanged = true;
        adjustTokens(previous.contribution, null);
      }
    }
    if (tokensChanged || (sawTokens && lastAppliedRevision === null)) {
      store.updateAgentTelemetry(agentId, {
        harness: "gemini-cli",
        project: meta.project,
        tokens: {
          ...totals,
          total: Math.max(totals.total, totals.input + totals.output),
          contextLimit: DEFAULT_CONTEXT_LIMIT,
        },
      });
    }
    records = nextRecords;
    lastAppliedRevision = revision.key;
  }

  function activate(target) {
    currentSessionId = target.id;
    currentMeta = target;
    resetCursor();
    store.resetSession({
      sessionId: target.id,
      sessionLabel: target.label,
      sessionActive: true,
      demo: false,
      replay: null,
    });
  }

  function selectRootSession(sessionId) {
    const target = listRootSessions().find((s) => s.id === sessionId);
    if (!target) return { ok: false, error: "Gemini CLI session not found: " + sessionId };
    pinned = true;
    activate(target);
    applySessionFile(target);
    return { ok: true, sessionId: target.id, label: target.label };
  }

  function poll() {
    if (!pinned) {
      const sessions = listRootSessions();
      if (sessions.length && (sessions[0].id !== currentSessionId || sessions[0].file !== currentMeta?.file)) {
        activate(sessions[0]);
      }
    }
    if (currentMeta) applySessionFile(currentMeta);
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

  return { listRootSessions, selectRootSession, getCurrentSessionId: () => currentSessionId, poll, start, stop };
}
