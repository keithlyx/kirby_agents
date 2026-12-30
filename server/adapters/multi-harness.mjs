/**
 * Unified multi-harness live session coordinator for Kirby Agents.
 *
 * Manages Codex JSONL, Antigravity transcript.jsonl, OpenCode (JSON + SQLite),
 * Claude Code JSONL, and Gemini CLI JSON adapters side-by-side:
 *   - `--harness auto` (default): discovers sessions from all 5 harnesses and follows
 *     the most recently updated root session.
 *   - `--harness codex|antigravity|opencode|claude-code|gemini-cli`: single harness.
 *   - `--all-sessions` (or selecting `"__all__"`): Unified All-Town mode polling up to
 *     12 active sessions across all harnesses into one plaza with namespaced IDs so
 *     cross-harness file collisions show up live!
 */

import os from "node:os";
import path from "node:path";

import { createCodexJsonlAdapter } from "./codex-jsonl.mjs";
import { createAntigravityAdapter, defaultAntigravityRoots } from "./antigravity.mjs";
import { createOpenCodeAdapter, defaultOpenCodeDir } from "./opencode.mjs";
import { createClaudeCodeAdapter, defaultClaudeProjectsDir } from "./claude-code.mjs";
import { createGeminiCliAdapter, defaultGeminiChatsRoot } from "./gemini-cli.mjs";

export const ALL_SESSIONS_ID = "__all__";
const MAX_ALL_TOWN_SESSIONS = 12;
const ALL_TOWN_RECENCY_MS = 2 * 60 * 60 * 1000;

/**
 * Wraps a base session store so an individual sub-adapter in All-Town mode
 * writes under a unique `${prefix}:${id}` namespace without resetting or
 * overwriting other sessions' metadata.
 */
export function createNamespacedStoreProxy(baseStore, { prefix, harness, project = "" }) {
  const ns = String(prefix || harness || "session").replace(/[^a-zA-Z0-9_-]/g, "");
  const nsId = (id) => {
    const raw = String(id || "");
    return raw.startsWith(`${ns}:`) ? raw : `${ns}:${raw}`;
  };

  return {
    get agents() {
      return baseStore.agents;
    },
    get sseClients() {
      return baseStore.sseClients;
    },
    get seq() {
      return baseStore.seq;
    },
    getSnapshot: () => baseStore.getSnapshot(),
    getDeliverables: () => baseStore.getDeliverables(),
    getFileCollisions: () => baseStore.getFileCollisions(),
    checkFileLock: (opts = {}) => baseStore.checkFileLock({
      ...opts,
      agentId: opts.agentId ? nsId(opts.agentId) : "",
    }),
    getAgent: (id) => baseStore.getAgent(nsId(id)),
    findAgentByThreadId: (threadId) => {
      if (!threadId) return null;
      for (const a of baseStore.agents.values()) {
        if (a.id.startsWith(`${ns}:`) && a.threadId === threadId) return a;
      }
      return null;
    },
    spawnAgent: (opts = {}) => baseStore.spawnAgent({
      ...opts,
      id: nsId(opts.id),
      harness: opts.harness || harness,
      project: opts.project || project,
    }),
    updateTask: (id, task) => baseStore.updateTask(nsId(id), task),
    updateAgentTelemetry: (id, patch = {}, opts) => baseStore.updateAgentTelemetry(
      nsId(id),
      {
        ...patch,
        harness: patch.harness || harness,
        ...(patch.project || project ? { project: patch.project || project } : {}),
      },
      opts
    ),
    pushAgentText: (id, text, meta) => baseStore.pushAgentText(nsId(id), text, meta),
    completeAgent: (id, summary, at) => baseStore.completeAgent(nsId(id), summary, at),
    failAgent: (id, reason) => baseStore.failAgent(nsId(id), reason),
    failAllActive: (reason = "") => {
      for (const a of baseStore.agents.values()) {
        if (a.id.startsWith(`${ns}:`) && a.state !== "resting" && !String(a.state).startsWith("failed")) {
          baseStore.failAgent(a.id, reason);
        }
      }
    },
    recallAgent: (id) => baseStore.recallAgent(nsId(id)),
    setAgentState: (id, state, extra) => baseStore.setAgentState(nsId(id), state, extra),
    checkStalls: (nowMs) => baseStore.checkStalls(nowMs),
    broadcast: (type, data) => baseStore.broadcast(type, data),
    // Prevent individual sub-adapters from wiping shared unified plaza state
    setSessionMeta: () => {},
    resetSession: () => {},
  };
}

export function createMultiHarnessAdapter({
  store,
  harness = "auto",
  sessionsDir = path.join(os.homedir(), ".codex", "sessions"),
  antigravityDir = null,
  opencodeDir = defaultOpenCodeDir(),
  claudeDir = defaultClaudeProjectsDir(),
  geminiDir = defaultGeminiChatsRoot(),
  allSessions = false,
  pollMs = 900,
} = {}) {
  const mode = String(harness || "auto").toLowerCase();
  const adapters = new Map();

  function buildAdapter(name, targetStore) {
    switch (name) {
      case "codex":
        return createCodexJsonlAdapter({ store: targetStore, sessionsDir, pollMs });
      case "antigravity": {
        const roots = antigravityDir ? [antigravityDir] : defaultAntigravityRoots();
        return createAntigravityAdapter({ store: targetStore, roots, pollMs });
      }
      case "opencode":
        return createOpenCodeAdapter({ store: targetStore, dataDir: opencodeDir, pollMs });
      case "claude-code":
        return createClaudeCodeAdapter({ store: targetStore, projectsDir: claudeDir, pollMs });
      case "gemini-cli":
        return createGeminiCliAdapter({ store: targetStore, rootDir: geminiDir, pollMs });
      default:
        return null;
    }
  }

  for (const name of ["codex", "antigravity", "opencode", "claude-code", "gemini-cli"]) {
    if (mode === "auto" || mode === name) {
      const inst = buildAdapter(name, store);
      if (inst) adapters.set(name, inst);
    }
  }

  let activeHarness = null;
  let activeSessionId = null;
  let pinned = false;
  let allSessionsMode = Boolean(allSessions);
  let lastAllTownLabel = "";
  const allTownChildren = new Map(); // `${harness}:${sessionId}` -> adapter
  let timer = null;

  function listRawSessions() {
    const combined = [];
    for (const [name, adapter] of adapters) {
      const sessions = adapter.listRootSessions().map((s) => ({
        ...s,
        harness: s.harness || name,
        active: !allSessionsMode && name === activeHarness && s.id === activeSessionId,
      }));
      combined.push(...sessions);
    }
    combined.sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
    return combined;
  }

  function listRootSessions() {
    const combined = listRawSessions();
    if (combined.length > 0 || allSessionsMode) {
      combined.unshift({
        id: ALL_SESSIONS_ID,
        label: "★ All Live Sessions (Unified Town)",
        harness: "all",
        mtime: Number.MAX_SAFE_INTEGER,
        active: allSessionsMode,
      });
    }
    return combined;
  }

  function stopAllTownChildren() {
    for (const child of allTownChildren.values()) {
      if (typeof child.stop === "function") child.stop();
    }
    allTownChildren.clear();
    lastAllTownLabel = "";
  }

  function pollAllTown() {
    const raw = listRawSessions();
    const now = Date.now();
    const chosen = raw.length <= MAX_ALL_TOWN_SESSIONS
      ? raw
      : raw.filter((s) => now - (s.mtime || 0) <= ALL_TOWN_RECENCY_MS).slice(0, MAX_ALL_TOWN_SESSIONS);
    const activeSet = chosen.length > 0 ? chosen : raw.slice(0, MAX_ALL_TOWN_SESSIONS);

    for (const s of activeSet) {
      const key = `${s.harness}:${s.id}`;
      let child = allTownChildren.get(key);
      if (!child) {
        const prefix = `${s.harness}-${String(s.id).replace(/[^a-zA-Z0-9]/g, "").slice(-6)}`;
        const project = s.project || (typeof s.label === "string" && s.label.includes(":") ? s.label.split(":")[0].trim() : "");
        const proxy = createNamespacedStoreProxy(store, { prefix, harness: s.harness, project });
        child = buildAdapter(s.harness, proxy);
        if (!child) continue;
        allTownChildren.set(key, child);
        child.selectRootSession(s.id);
      } else {
        child.poll();
      }
    }

    activeHarness = "all";
    activeSessionId = ALL_SESSIONS_ID;
    const label = `All Live Sessions · ${activeSet.length} active`;
    if (label !== lastAllTownLabel) {
      lastAllTownLabel = label;
      store.setSessionMeta({
        sessionId: ALL_SESSIONS_ID,
        sessionLabel: label,
        sessionActive: activeSet.length > 0,
        demo: false,
      });
    }
  }

  function poll() {
    if (allSessionsMode) {
      pollAllTown();
      return;
    }

    if (pinned && activeHarness && adapters.has(activeHarness)) {
      adapters.get(activeHarness).poll();
      return;
    }

    const sessions = listRawSessions();
    if (sessions.length === 0) return;

    const newest = sessions[0];
    const nextHarness = newest.harness;
    const nextId = newest.id;

    if (nextHarness !== activeHarness || nextId !== activeSessionId) {
      activeHarness = nextHarness;
      activeSessionId = nextId;
      adapters.get(activeHarness).selectRootSession(nextId);
      return;
    }
    adapters.get(activeHarness).poll();
  }

  function selectRootSession(sessionId) {
    if (sessionId === ALL_SESSIONS_ID) {
      stopAllTownChildren();
      allSessionsMode = true;
      pinned = true;
      activeHarness = "all";
      activeSessionId = ALL_SESSIONS_ID;
      store.resetSession({
        sessionId: ALL_SESSIONS_ID,
        sessionLabel: "All Live Sessions · loading…",
        sessionActive: true,
        demo: false,
        replay: null,
      });
      pollAllTown();
      return {
        ok: true,
        sessionId: ALL_SESSIONS_ID,
        harness: "all",
        allSessions: true,
      };
    }

    if (sessionId === null || sessionId === "auto") {
      stopAllTownChildren();
      allSessionsMode = false;
      pinned = false;
      activeHarness = null;
      activeSessionId = null;
      poll();
      return {
        ok: true,
        sessionId: activeSessionId,
        harness: activeHarness,
        pinned: false,
      };
    }

    const targetId = String(sessionId);
    for (const [name, adapter] of adapters) {
      const match = adapter.listRootSessions().find((s) => s.id === targetId);
      if (match) {
        stopAllTownChildren();
        allSessionsMode = false;
        pinned = true;
        activeHarness = name;
        activeSessionId = targetId;
        const result = adapter.selectRootSession(targetId);
        return { ...result, harness: name };
      }
    }
    return { ok: false, error: `Root session not found in any harness: ${targetId}` };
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
    stopAllTownChildren();
    for (const adapter of adapters.values()) {
      if (typeof adapter.stop === "function") adapter.stop();
    }
  }

  return {
    harness: mode,
    adapters,
    start,
    stop,
    poll,
    listRootSessions,
    selectRootSession,
    getCurrentSessionId: () => activeSessionId,
    getCurrentHarness: () => activeHarness,
    isAllSessionsMode: () => allSessionsMode,
  };
}
