/**
 * Timestamp-merged Codex session replay adapter for Kirby Agents.
 *
 * Merges a root rollout JSONL file and its descendant subagent rollout files
 * in chronological order (skipping pre-birth forked parent context), compresses
 * idle gaps > 120s down to 1.2s, and supports pause / resume / live speed change.
 */

import fs from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import {
  FORK_TOLERANCE_MS,
  createCodexJsonlAdapter,
  findRolloutDirs,
  formatSessionLabel,
  listRolloutsInDir,
  readSessionMeta,
  safeParseJson,
  shortAgentId,
} from "./codex-jsonl.mjs";

const IDLE_GAP_THRESHOLD_MS = 120000;
const COMPRESSED_IDLE_GAP_MS = 1200;

export function createReplayAdapter({
  store,
  file,
  speed: initialSpeed = 20,
  sessionsDir = null,
} = {}) {
  const rootFile = path.resolve(String(file));
  const fallbackId = `replay-${randomUUID()}`;
  let speed = Math.max(0.25, Number(initialSpeed) || 20);
  let paused = false;
  let stopped = false;
  let active = false;
  let finished = false;
  let currentIndex = 0;
  let totalEvents = 0;
  let matched = 0;
  let dropped = 0;
  let wakeResolve = null;
  let runPromise = null;

  function wake() {
    if (wakeResolve) {
      const fn = wakeResolve;
      wakeResolve = null;
      fn();
    }
  }

  function waitInterruptible(ms) {
    return new Promise(resolve => {
      const timer = setTimeout(() => {
        if (wakeResolve === done) wakeResolve = null;
        resolve();
      }, Math.max(0, ms));
      function done() {
        clearTimeout(timer);
        resolve();
      }
      wakeResolve = done;
    });
  }

  function getStatus() {
    return {
      active,
      paused,
      finished,
      speed,
      file: rootFile,
      currentIndex,
      totalEvents,
      progress: totalEvents > 0 ? Number((currentIndex / totalEvents).toFixed(4)) : 0,
      matched,
      dropped,
    };
  }

  function syncMeta() {
    store.setSessionMeta({
      replay: getStatus(),
      sessionActive: active && !finished,
      demo: true,
    });
  }

  function discoverSubagentFiles(replayRootId) {
    const candidateDirs = new Set([path.dirname(rootFile)]);
    if (sessionsDir) {
      for (const d of findRolloutDirs(sessionsDir)) {
        candidateDirs.add(d);
      }
    }

    // Index all subagent rollouts in candidate directories first so nested
    // parent_thread_id chains resolve cleanly regardless of scan order.
    const allSubs = new Map();
    for (const dir of candidateDirs) {
      for (const f of listRolloutsInDir(dir)) {
        if (path.resolve(f) === rootFile) continue;
        const meta = readSessionMeta(f);
        if (!meta) continue;
        const spawn = meta.source && typeof meta.source === "object" && meta.source.subagent
          ? meta.source.subagent.thread_spawn
          : null;
        if (!spawn || !spawn.parent_thread_id) continue;
        const ownId = meta.id || meta.session_id;
        if (!ownId) continue;
        allSubs.set(ownId, {
          id: ownId,
          file: f,
          parent: spawn.parent_thread_id,
          agentPath: spawn.agent_path || null,
          nick: spawn.agent_nickname || null,
          bornAt: meta.timestamp ? new Date(meta.timestamp).getTime() : 0,
        });
      }
    }

    const included = new Map();
    function belongs(info, visited = new Set()) {
      if (!info || !info.parent) return false;
      if (info.parent === replayRootId) return true;
      if (visited.has(info.parent)) return false;
      visited.add(info.parent);
      const p = allSubs.get(info.parent);
      return p ? belongs(p, visited) : false;
    }

    for (const [id, info] of allSubs) {
      if (belongs(info)) included.set(id, info);
    }
    return included;
  }

  function buildTimeline() {
    const rootMeta = readSessionMeta(rootFile);
    const replayRootId = rootMeta ? (rootMeta.id || rootMeta.session_id) : null;
    const label = rootMeta ? `Replay · ${formatSessionLabel(rootMeta)}` : `Replay · ${path.basename(rootFile)}`;
    const subFiles = replayRootId ? discoverSubagentFiles(replayRootId) : new Map();

    const tagged = [];
    for (const line of fs.readFileSync(rootFile, "utf8").split("\n")) {
      if (line.trim()) tagged.push({ line, tid: null, bornAt: 0 });
    }
    for (const [tid, info] of subFiles) {
      for (const line of fs.readFileSync(info.file, "utf8").split("\n")) {
        if (line.trim()) tagged.push({ line, tid, bornAt: info.bornAt });
      }
    }

    const events = tagged
      .map(entry => ({ ...entry, rec: safeParseJson(entry.line) }))
      .filter(entry => entry.rec && entry.rec.timestamp)
      .map(entry => ({ ...entry, ts: new Date(entry.rec.timestamp).getTime() }))
      .filter(entry => Number.isFinite(entry.ts))
      .filter(entry => !entry.tid || entry.ts >= entry.bornAt - FORK_TOLERANCE_MS)
      .sort((a, b) => a.ts - b.ts);

    return { replayRootId, label, subFiles, events };
  }

  async function runLoop() {
    const parser = createCodexJsonlAdapter({ store });
    const { replayRootId, label, subFiles, events } = buildTimeline();

    totalEvents = events.length;
    currentIndex = 0;
    matched = 0;
    dropped = 0;
    active = true;
    finished = false;
    stopped = false;

    store.resetSession({
      sessionId: replayRootId || fallbackId,
      sessionLabel: label,
      sessionActive: true,
      demo: true,
      replay: getStatus(),
    });

    let prevTs = null;

    for (let i = 0; i < events.length; i++) {
      if (stopped) break;

      while (paused && !stopped) {
        await waitInterruptible(200);
      }
      if (stopped) break;

      const entry = events[i];
      if (prevTs !== null) {
        const rawGap = Math.max(0, entry.ts - prevTs);
        let remainingDelay = rawGap > IDLE_GAP_THRESHOLD_MS
          ? Math.min(rawGap / speed, COMPRESSED_IDLE_GAP_MS)
          : rawGap / speed;

        while (remainingDelay > 0 && !stopped) {
          if (paused) {
            await waitInterruptible(200);
            continue;
          }
          const slice = Math.min(remainingDelay, 100);
          const before = Date.now();
          await waitInterruptible(slice);
          const elapsed = Date.now() - before;
          remainingDelay -= elapsed;
          // Recompute remaining delay proportionally if speed changed sharply
          if (rawGap > 0 && remainingDelay > (rawGap / speed)) {
            remainingDelay = Math.min(remainingDelay, rawGap / speed);
          }
        }
      }
      if (stopped) break;
      prevTs = entry.ts;

      if (entry.tid === null) {
        parser.processRootLine(entry.line);
      } else {
        let agent = store.findAgentByThreadId(entry.tid);
        if (!agent && subFiles.has(entry.tid)) {
          const info = subFiles.get(entry.tid);
          const fallbackName = (info.agentPath || "").split("/").filter(Boolean).pop()
            || info.nick
            || shortAgentId(entry.tid);
          agent = store.spawnAgent({
            id: shortAgentId(entry.tid),
            name: fallbackName,
            threadId: entry.tid,
            task: fallbackName,
            state: "working",
            text: "Starting work...",
          });
        }
        if (agent) {
          matched++;
          parser.processAgentLine(agent, entry.line);
        } else {
          dropped++;
        }
      }

      currentIndex = i + 1;
    }

    active = false;
    finished = !stopped;
    syncMeta();
  }

  function start() {
    if (runPromise) return runPromise;
    stopped = false;
    paused = false;
    runPromise = runLoop().catch(err => {
      active = false;
      finished = true;
      syncMeta();
      throw err;
    });
    return runPromise;
  }

  function pause() {
    if (!paused) {
      paused = true;
      syncMeta();
      wake();
    }
    return getStatus();
  }

  function resume() {
    if (paused) {
      paused = false;
      syncMeta();
      wake();
    }
    return getStatus();
  }

  function setSpeed(nextSpeed) {
    const parsed = Number(nextSpeed);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return getStatus();
    }
    speed = Math.max(0.25, Math.min(500, parsed));
    syncMeta();
    wake();
    return getStatus();
  }

  function stop() {
    stopped = true;
    active = false;
    paused = false;
    wake();
  }

  return {
    start,
    pause,
    resume,
    setSpeed,
    getStatus,
    stop,
  };
}
