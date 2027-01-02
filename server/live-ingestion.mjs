import { ingestHookEvent } from "./hook-ingest.mjs";
import { INACTIVE_STATES } from "./lifecycle-spec.mjs";
import { applyTokenPatch, emptyTokens } from "./store-helpers.mjs";

function hasSettled(agent) {
  return agent.state === "completed" || INACTIVE_STATES.has(agent.state);
}

/**
 * Keeps hook workers and transcript projections in one store. A transcript
 * reader can release only its own membership. Full native worker IDs, scoped
 * by harness, join the two sources without relying on shortened display IDs.
 */
export function createLiveIngestion(store) {
  const hookWorkers = new Map();
  const transcriptRefs = new Map();

  function availableId(preferred, harness, workerId) {
    if (!store.getAgent(preferred)) return preferred;
    const qualified = `${harness}:${workerId}`;
    let candidate = qualified;
    let suffix = 2;
    while (store.getAgent(candidate)) candidate = `${qualified}:${suffix++}`;
    return candidate;
  }

  function ingestHook(payload, options) {
    const receivedAt = Date.now();
    const result = ingestHookEvent(store, payload, {
      ...options,
      resolveAgentId(harness, workerId) {
        const agent = store.findAgentByThreadId(workerId, harness);
        return agent?.id ?? availableId(workerId, harness, workerId);
      },
    });
    if (result.ok && store.getAgent(result.agentId)) hookWorkers.set(result.agentId, receivedAt);
    return result;
  }

  function hasHookOnlyWorkers() {
    for (const id of hookWorkers.keys()) {
      if (!transcriptRefs.has(id) && store.getAgent(id)) return true;
    }
    return false;
  }

  function createTranscriptView(harness, {
    sessionId = undefined,
    project = undefined,
    beforeReset = () => {},
    publishMeta = (_meta) => {},
  } = {}) {
    const members = new Set();
    const tokenTotals = new Map();

    function getAgent(id) {
      return members.has(id) ? store.getAgent(id) : undefined;
    }

    function findAgentByThreadId(threadId) {
      if (!threadId) return null;
      for (const id of members) {
        const agent = store.getAgent(id);
        if (agent?.threadId === threadId) return agent;
      }
      return null;
    }

    function spawnAgent(opts) {
      const workerId = opts.threadId;
      const preferred = sessionId ? `${harness}:${sessionId}:${opts.id}` : opts.id;
      const existing = workerId ? store.findAgentByThreadId(workerId, harness) : getAgent(preferred);
      const agent = existing ?? store.spawnAgent({
        ...opts,
        id: availableId(preferred, harness, workerId || preferred),
        harness,
        project: opts.project || project,
      });
      if (!members.has(agent.id)) {
        members.add(agent.id);
        transcriptRefs.set(agent.id, (transcriptRefs.get(agent.id) || 0) + 1);
        const totals = emptyTokens(opts.tokens?.contextLimit);
        if (opts.tokens) applyTokenPatch(totals, opts.tokens);
        tokenTotals.set(agent.id, totals);
      }
      if (existing) {
        store.updateAgentTelemetry(agent.id, {
          sessionPath: agent.sessionPath || opts.sessionPath,
          resumeCommand: agent.resumeCommand || opts.resumeCommand,
          model: opts.model,
        }, { forceBroadcast: true, touchActivity: false });
      }
      return agent;
    }

    function clear() {
      const retired = [];
      for (const id of members) {
        const count = transcriptRefs.get(id) - 1;
        if (count > 0) {
          transcriptRefs.set(id, count);
        } else {
          transcriptRefs.delete(id);
          if (!hookWorkers.has(id)) retired.push(id);
        }
      }
      members.clear();
      tokenTotals.clear();
      store.removeAgents(retired);
    }

    function updateAgentTelemetry(id, patch, options) {
      const agent = getAgent(id);
      if (!agent) return false;
      const hasHook = hookWorkers.has(agent.id);
      let tokens;
      if (patch.tokens) {
        const totals = tokenTotals.get(agent.id);
        applyTokenPatch(totals, patch.tokens);
        tokens = totals;
        if (hasHook && patch.tokens.mode === "add") {
          // Replaying the transcript rebuilds its totals from zero. Keep the
          // retained worker's published totals until the reader catches up.
          tokens = { ...totals };
          for (const field of ["input", "output", "cached", "total"]) {
            tokens[field] = Math.max(totals[field], agent.tokens[field]);
          }
        }
      }
      if (!hasHook) return store.updateAgentTelemetry(agent.id, { ...patch, tokens }, options);

      const { files, links, sessionPath, resumeCommand, model } = patch;
      return store.updateAgentTelemetry(agent.id, { tokens, files, links, sessionPath, resumeCommand, model }, {
        ...options,
        forceBroadcast: true,
        touchActivity: false,
      });
    }

    function pushAgentText(id, text, options) {
      const agent = getAgent(id);
      if (!agent) return false;
      if (!hookWorkers.has(agent.id)) return store.pushAgentText(agent.id, text, options);
      if (agent.history.includes(String(text).replace(/\r/g, "").trim())) return false;
      return store.pushAgentText(agent.id, text, { ...options, historyOnly: true });
    }

    function withoutHookOwner(id, apply) {
      const agent = getAgent(id);
      return agent && !hookWorkers.has(agent.id) ? apply(agent.id) : false;
    }

    function transition(agent, at, isApplicable, apply) {
      if (!agent) return false;
      const lastAt = hookWorkers.get(agent.id);
      if (lastAt === undefined) return apply(agent.id);
      if (!isApplicable(agent) || !Number.isFinite(at) || at <= lastAt) return false;
      const applied = apply(agent.id);
      if (applied) hookWorkers.set(agent.id, at);
      return applied;
    }

    return {
      clear,
      store: {
        findAgentByThreadId,
        spawnAgent,
        updateAgentTelemetry,
        pushAgentText,
        updateTask: (id, task) => withoutHookOwner(id, (publicId) => store.updateTask(publicId, task)),
        completeAgent: (id, summary, at) => {
          const agent = getAgent(id);
          const applied = transition(agent, at, (a) => !hasSettled(a), (publicId) => store.completeAgent(publicId, summary, at));
          if (!applied && summary && agent && hookWorkers.has(agent.id)) {
            pushAgentText(agent.id, summary, { at, source: "task_complete" });
          }
          return applied;
        },
        failAgent: (id, reason, at) => transition(getAgent(id), at, (a) => !hasSettled(a),
          (publicId) => store.failAgent(publicId, reason)),
        failAllActive: (reason) => {
          for (const id of members) {
            const agent = getAgent(id);
            if (agent && ["working", "stalled", "spawning", "recalled"].includes(agent.state)) {
              withoutHookOwner(id, (publicId) => store.failAgent(publicId, reason));
            }
          }
        },
        recallAgent: (id, at) => transition(getAgent(id), at, (a) => hasSettled(a) || a.state === "stalled", store.recallAgent),
        setAgentState: (id, state, extra, at) => transition(getAgent(id), at, (a) => state === "working" && hasSettled(a),
          (publicId) => hookWorkers.has(publicId) ? store.recallAgent(publicId) : store.setAgentState(publicId, state, extra)),
        setSessionMeta: publishMeta,
        resetSession(meta) {
          beforeReset();
          clear();
          publishMeta(meta);
        },
      },
    };
  }

  return { ingestHook, createTranscriptView, hasHookOnlyWorkers };
}
