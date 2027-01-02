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
import { createLiveIngestion } from "../live-ingestion.mjs";

import { createCodexJsonlAdapter } from "./codex-jsonl.mjs";
import { createAntigravityAdapter, defaultAntigravityRoots } from "./antigravity.mjs";
import { createOpenCodeAdapter, defaultOpenCodeDir } from "./opencode.mjs";
import { createClaudeCodeAdapter, defaultClaudeProjectsDir } from "./claude-code.mjs";
import { createGeminiCliAdapter, defaultGeminiChatsRoot } from "./gemini-cli.mjs";

export const ALL_SESSIONS_ID = "__all__";
const MAX_ALL_TOWN_SESSIONS = 12;
const ALL_TOWN_RECENCY_MS = 2 * 60 * 60 * 1000;

export function createMultiHarnessAdapter({
  store = undefined,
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
  const live = createLiveIngestion(store);
  const adapters = new Map();
  const singleViews = new Map();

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
      const view = live.createTranscriptView(name, {
        publishMeta: store.setSessionMeta,
        beforeReset() {
          stopAllTownChildren();
          if (activeHarness !== name) singleViews.get(activeHarness)?.clear();
        },
      });
      adapters.set(name, buildAdapter(name, view.store));
      singleViews.set(name, view);
    }
  }

  let activeHarness = null;
  let activeSessionId = null;
  let pinned = false;
  let allSessionsMode = Boolean(allSessions);
  let lastAllTownLabel = "";
  const allTownChildren = new Map();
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
    for (const { adapter, view } of allTownChildren.values()) {
      adapter.stop();
      view.clear();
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
    const activeKeys = new Set();

    for (const s of activeSet) {
      const key = JSON.stringify([s.harness, s.id]);
      const child = allTownChildren.get(key);
      if (!child) {
        const project = s.project || (typeof s.label === "string" && s.label.includes(":") ? s.label.split(":")[0].trim() : "");
        const view = live.createTranscriptView(s.harness, { sessionId: s.id, project });
        const adapter = buildAdapter(s.harness, view.store);
        if (!adapter?.selectRootSession(s.id).ok) continue;
        allTownChildren.set(key, { adapter, view });
      } else {
        child.adapter.poll();
      }
      activeKeys.add(key);
    }
    for (const [key, { adapter, view }] of allTownChildren) {
      if (activeKeys.has(key)) continue;
      adapter.stop();
      view.clear();
      allTownChildren.delete(key);
    }

    activeHarness = "all";
    activeSessionId = ALL_SESSIONS_ID;
    const hasHooks = live.hasHookOnlyWorkers();
    const kind = activeKeys.size === 1 ? "transcript" : "transcripts";
    const label = `All Live Sessions · ${activeKeys.size} ${kind}${hasHooks ? " + live hooks" : ""}`;
    if (label !== lastAllTownLabel) {
      lastAllTownLabel = label;
      store.setSessionMeta({
        sessionId: ALL_SESSIONS_ID,
        sessionLabel: label,
        sessionActive: activeKeys.size > 0 || hasHooks,
        demo: false,
      });
    }
  }

  function clearSelection() {
    singleViews.get(activeHarness)?.clear();
    stopAllTownChildren();
    allSessionsMode = false;
    activeHarness = null;
    activeSessionId = null;
    const hasHooks = live.hasHookOnlyWorkers();
    store.setSessionMeta({
      sessionId: null,
      sessionActive: hasHooks,
      sessionLabel: hasHooks ? "Live Hook Session" : "",
    });
  }

  function selectSingle(name, id) {
    const adapter = adapters.get(name);
    if (!allSessionsMode && name === activeHarness && id === activeSessionId) {
      adapter.poll();
      return { ok: true, sessionId: id, label: store.getSnapshot().sessionLabel, harness: name };
    }
    const result = adapter.selectRootSession(id);
    if (!result.ok) return result;
    allSessionsMode = false;
    activeHarness = name;
    activeSessionId = id;
    return { ...result, harness: name };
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
    if (sessions.length === 0) {
      if (activeSessionId !== null) clearSelection();
      return;
    }

    const newest = sessions[0];
    const nextHarness = newest.harness;
    const nextId = newest.id;

    if (nextHarness !== activeHarness || nextId !== activeSessionId) {
      selectSingle(nextHarness, nextId);
      return;
    }
    adapters.get(activeHarness).poll();
  }

  function selectRootSession(sessionId) {
    if (sessionId === ALL_SESSIONS_ID) {
      singleViews.get(activeHarness)?.clear();
      allSessionsMode = true;
      pinned = true;
      pollAllTown();
      return {
        ok: true,
        sessionId: ALL_SESSIONS_ID,
        harness: "all",
        allSessions: true,
      };
    }

    if (sessionId === null || sessionId === "auto") {
      pinned = false;
      const newest = listRawSessions()[0];
      if (newest) {
        selectSingle(newest.harness, newest.id);
      } else {
        clearSelection();
      }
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
        const result = selectSingle(name, targetId);
        if (result.ok) pinned = true;
        return result;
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
    for (const [name, adapter] of adapters) {
      adapter.stop();
      singleViews.get(name).clear();
    }
  }

  return {
    harness: mode,
    adapters,
    start,
    stop,
    poll,
    ingestHook: live.ingestHook,
    listRootSessions,
    selectRootSession,
    getCurrentSessionId: () => activeSessionId,
    getCurrentHarness: () => activeHarness,
    isAllSessionsMode: () => allSessionsMode,
  };
}
