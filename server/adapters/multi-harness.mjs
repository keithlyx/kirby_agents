/**
 * Unified multi-harness live session coordinator for Kirby Agents.
 *
 * Manages Codex JSONL, Antigravity transcript.jsonl, and OpenCode (JSON + SQLite)
 * adapters side-by-side:
 *   - `--harness auto` (default): discovers sessions from all 3 harnesses and follows
 *     the most recently updated root session.
 *   - `--harness codex|antigravity|opencode`: limits watching to a single harness.
 *   - Lets the UI switch live across any harness session via `/api/sessions/select`.
 */

import os from "node:os";
import path from "node:path";

import { createCodexJsonlAdapter } from "./codex-jsonl.mjs";
import { createAntigravityAdapter, defaultAntigravityRoots } from "./antigravity.mjs";
import { createOpenCodeAdapter, defaultOpenCodeDir } from "./opencode.mjs";

export function createMultiHarnessAdapter({
  store,
  harness = "auto",
  sessionsDir = path.join(os.homedir(), ".codex", "sessions"),
  antigravityDir = null,
  opencodeDir = defaultOpenCodeDir(),
  pollMs = 900,
} = {}) {
  const mode = String(harness || "auto").toLowerCase();
  const adapters = new Map();

  if (mode === "auto" || mode === "codex") {
    adapters.set("codex", createCodexJsonlAdapter({ store, sessionsDir, pollMs }));
  }
  if (mode === "auto" || mode === "antigravity") {
    const roots = antigravityDir ? [antigravityDir] : defaultAntigravityRoots();
    adapters.set("antigravity", createAntigravityAdapter({ store, roots, pollMs }));
  }
  if (mode === "auto" || mode === "opencode") {
    adapters.set("opencode", createOpenCodeAdapter({ store, dataDir: opencodeDir, pollMs }));
  }

  let activeHarness = null;
  let activeSessionId = null;
  let pinned = false;
  let timer = null;

  function listRootSessions() {
    const combined = [];
    for (const [name, adapter] of adapters) {
      const sessions = adapter.listRootSessions().map((s) => ({
        ...s,
        harness: s.harness || name,
        active: name === activeHarness && s.id === activeSessionId,
      }));
      combined.push(...sessions);
    }
    combined.sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
    return combined;
  }

  function poll() {
    if (pinned && activeHarness && adapters.has(activeHarness)) {
      adapters.get(activeHarness).poll();
      return;
    }

    // In auto mode, pick the harness with the most recently updated root session
    const sessions = listRootSessions();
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
    if (sessionId === null || sessionId === "auto") {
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
  };
}
