/**
 * Synthetic multi-agent swarm demo adapter for Kirby Agents.
 *
 * Supports arbitrary agent counts (1, 8, 16, 24, 30, 35+), seeds realistic
 * mixed initial states (working, completed, failed, stalled) immediately on
 * load so every state badge/animation is visible, and runs a gentle interval
 * advancing agent lifecycles cleanly around Waddle Dee Town Plaza.
 */

import {
  CURATED_SCENARIOS,
  DEMO_ROLES,
  initialStatePlan,
  roleForIndex,
} from "../demo/scenarios.mjs";

export { DEMO_ROLES };

export function createDemoSwarmAdapter({
  store = undefined,
  agents: agentCount = 16,
  scenario = null,
  tickMs = null,
} = {}) {
  const curated = scenario && Object.prototype.hasOwnProperty.call(CURATED_SCENARIOS, scenario)
    ? CURATED_SCENARIOS[scenario]
    : null;
  const isCuratedScenario = Boolean(curated);
  const count = isCuratedScenario
    ? curated.agents.length
    : Math.max(1, Math.min(200, Math.floor(Number(agentCount) || 16)));
  const effectiveTickMs = tickMs ?? (isCuratedScenario ? 5000 : 2600);
  const cursors = new Map(); // id -> { role, lineIndex, cycle }
  let timer = null;
  let tickIndex = 0;
  let courierRestTicks = 0;

  function seedCuratedScenario() {
    store.resetSession({
      sessionId: curated.sessionId,
      sessionLabel: curated.sessionLabel,
      sessionActive: true,
      demo: true,
      replay: null,
    });

    const now = Date.now();
    curated.agents.forEach((spec, i) => {
      const baseTime = now - (curated.agents.length - i) * 14000;
      const inputTok = 18000 + i * 7400;
      const outputTok = 2600 + i * 1150;
      const threadPrefix = spec.harness === "antigravity" ? "agy-conv" : "sidebar-thread";
      const resumeCmd = spec.harness === "antigravity"
        ? `agy --conversation ${threadPrefix}-${String(i + 1).padStart(2, "0")}`
        : `codex resume ${threadPrefix}-${String(i + 1).padStart(2, "0")}`;

      store.spawnAgent({
        id: spec.id,
        name: spec.name,
        threadId: `${threadPrefix}-${String(i + 1).padStart(2, "0")}`,
        task: spec.task,
        state: "working",
        activity: spec.activity,
        harness: spec.harness,
        workMode: spec.workMode || "",
        parcelKind: spec.parcelKind || "",
        sourceApp: spec.sourceApp || "",
        links: spec.links || [],
        needsApproval: Boolean(spec.needsApproval),
        approvalPrompt: spec.approvalPrompt || "",
        lastTool: spec.lastTool,
        resumeCommand: resumeCmd,
        tokens: { input: inputTok, output: outputTok, cached: Math.round(inputTok * 0.3), total: inputTok + outputTok, contextLimit: 128000 },
        filesTouched: spec.filesTouched,
        text: spec.lines[0],
        spawnedAt: baseTime,
        lastActivityAt: now,
      });

      if (spec.priorDeliverable) {
        // Seed a prior completed deliverable on Kirby's Delivery Desk before returning to active work
        store.updateAgentTelemetry(spec.id, {
          workMode: spec.workMode || "knowledge",
          parcelKind: spec.priorDeliverable.parcelKind || spec.parcelKind || "doc",
          sourceApp: spec.priorDeliverable.sourceApp || spec.sourceApp || "",
          links: spec.priorDeliverable.links || spec.links || [],
        }, { forceBroadcast: false, now: baseTime + 400 });
        store.completeAgent(spec.id, spec.priorDeliverable.summary, baseTime + 600);
        store.recallAgent(spec.id);
        store.updateAgentTelemetry(spec.id, {
          activity: spec.activity,
          workMode: spec.workMode || "",
          parcelKind: spec.parcelKind || "",
          sourceApp: spec.sourceApp || "",
          lastTool: spec.lastTool,
          links: spec.links || [],
        }, { forceBroadcast: false, now });
      }

      store.pushAgentText(spec.id, spec.lines[0], { now: baseTime + 900, at: baseTime + 900, source: "demo" });
      if (spec.activity === "done") {
        // Fresh completedAt so UI starts Courier/Designer actively walking up the central path to Kirby
        store.completeAgent(spec.id, spec.final, now);
      }
      cursors.set(spec.id, { role: spec, lineIndex: 1, cycle: 1 });
    });
  }

  function seedInitialAgents() {
    if (isCuratedScenario) {
      seedCuratedScenario();
      return;
    }

    store.resetSession({
      sessionId: `demo-swarm-${count}`,
      sessionLabel: `Waddle Dee Town Demo · ${count} agent${count === 1 ? "" : "s"}`,
      sessionActive: true,
      demo: true,
      replay: null,
    });

    const plan = initialStatePlan(count);
    const now = Date.now();

    const harnesses = ["codex", "antigravity", "opencode"];
    const demoActivities = ["reading", "editing", "running", "thinking"];
    const demoTools = {
      reading: "view_file server/session-store.mjs",
      editing: "replace_file_content public/js/roster.js",
      running: "npm test",
      thinking: "plan architecture",
    };
    const demoFiles = [
      "server/session-store.mjs",
      "server/server.mjs",
      "public/js/roster.js",
      "public/js/main.js",
      "public/js/actors.js",
      "public/css/kirby-agents.css",
      "scripts/verify-cli.mjs",
      "tests/unit/state-machine.prop.test.mjs",
    ];

    for (let i = 0; i < count; i++) {
      const role = roleForIndex(i);
      const id = `demo-${String(i + 1).padStart(2, "0")}`;
      const targetState = plan[i];
      const baseTime = now - (count - i) * 18000 - 12000;
      const harness = harnesses[i % harnesses.length];
      const needsApproval = count >= 12 && i === 5 && targetState === "working";
      const approvalPrompt = needsApproval ? "Allow running migration script?" : "";
      const activity = targetState === "completed" ? "done"
        : targetState === "failed" ? "error"
          : (targetState === "stalled" || needsApproval) ? "waiting"
            : demoActivities[i % demoActivities.length];
      const contextLimit = harness === "codex" ? 128000 : 200000;
      const inputTok = 14000 + ((i * 19731) % Math.floor(contextLimit * 0.72));
      const outputTok = 2200 + ((i * 3197) % 14000);
      const primaryFile = demoFiles[i % demoFiles.length];
      // Seed one intentional overlap between the first two active workers so File-Collision Radar is demoable
      const filesTouched = (count >= 4 && i === 2)
        ? ["server/session-store.mjs", primaryFile]
        : [primaryFile, demoFiles[(i + 3) % demoFiles.length]];
      const resumeCommand = harness === "antigravity"
        ? `agy --conversation demo-conv-${String(i + 1).padStart(2, "0")}`
        : harness === "opencode"
          ? `opencode -s ses_demo_${String(i + 1).padStart(2, "0")}`
          : `codex resume demo-thread-${String(i + 1).padStart(2, "0")}`;

      store.spawnAgent({
        id,
        name: role.name,
        threadId: `demo-thread-${String(i + 1).padStart(2, "0")}`,
        task: role.task,
        state: "working",
        activity,
        harness,
        needsApproval,
        approvalPrompt,
        lastTool: needsApproval ? "ask_approval" : (demoTools[activity] || ""),
        resumeCommand,
        tokens: { input: inputTok, output: outputTok, cached: Math.round(inputTok * 0.35), total: inputTok + outputTok, contextLimit },
        filesTouched,
        text: needsApproval ? approvalPrompt : role.lines[0],
        spawnedAt: baseTime,
        lastActivityAt: baseTime,
      });

      // Seed 1-2 initial history entries with spaced timestamps so drawer & bubble are populated
      store.pushAgentText(id, needsApproval ? approvalPrompt : role.lines[0], { now: baseTime + 200, at: baseTime + 200, source: "demo" });
      if (role.lines[1] && targetState !== "working") {
        store.pushAgentText(id, role.lines[1], { now: baseTime + 800, at: baseTime + 800, source: "demo" });
      }

      if (targetState === "completed") {
        store.completeAgent(id, role.final, baseTime + 1400);
        cursors.set(id, { role, lineIndex: role.lines.length, cycle: 1 });
      } else if (targetState === "failed") {
        store.failAgent(id, "Assertion mismatch in narrow sidebar viewport");
        cursors.set(id, { role, lineIndex: 2, cycle: 1 });
      } else if (targetState === "stalled") {
        store.setAgentState(id, "stalled", {
          activity: "waiting",
          lastActivityAt: now - 360000,
        });
        cursors.set(id, { role, lineIndex: 1, cycle: 1 });
      } else {
        cursors.set(id, { role, lineIndex: 1, cycle: 1 });
      }
    }
  }

  function stepCurated() {
    tickIndex++;
    // Advance subtle progress on the 4 bench workers without switching them to stalled/failed
    const workerIds = ["demo-01", "demo-02", "demo-03", "demo-04"];
    const targetId = workerIds[(tickIndex - 1) % workerIds.length];
    const cursor = cursors.get(targetId);
    if (cursor) {
      const line = cursor.role.lines[cursor.lineIndex % cursor.role.lines.length];
      cursor.lineIndex++;
      store.pushAgentText(targetId, line, { source: "demo" });
      store.updateAgentTelemetry(targetId, {
        activity: cursor.role.activity,
        tokens: { mode: "add", input: 420, output: 180, cached: 120 },
      });
    }

    // Gently recycle the delivery agent (demo-05) so a delivery walk is regularly visible while watching
    const courier = store.getAgent("demo-05");
    const courierCursor = cursors.get("demo-05");
    if (courier && courierCursor) {
      if (courier.state === "completed" || courier.state === "resting") {
        courierRestTicks++;
        if (courierRestTicks >= 4) {
          courierRestTicks = 0;
          store.recallAgent("demo-05");
          store.updateAgentTelemetry("demo-05", {
            activity: "editing",
            lastTool: courierCursor.role.lastTool || "pack_delivery",
            workMode: courierCursor.role.workMode || "swe",
            parcelKind: courierCursor.role.parcelKind || "code",
            sourceApp: courierCursor.role.sourceApp || "",
          });
          store.pushAgentText("demo-05", courierCursor.role.lines[0] || "Preparing next delivery...", { source: "demo" });
        }
      } else if (courier.state === "working") {
        store.completeAgent("demo-05", courierCursor.role.final || "Delivery ready for review!", Date.now());
      }
    }
  }

  function step() {
    if (isCuratedScenario) {
      stepCurated();
      return;
    }

    const ids = [...store.agents.keys()];
    if (ids.length === 0) return;

    const id = ids[tickIndex % ids.length];
    tickIndex++;
    const agent = store.getAgent(id);
    const cursor = cursors.get(id);
    if (!agent || !cursor) return;

    const { role } = cursor;

    if (agent.state === "stalled") {
      // Recover stalled agent with fresh output
      const line = role.lines[cursor.lineIndex % role.lines.length];
      cursor.lineIndex++;
      store.pushAgentText(id, `Recovered: ${line}`, { source: "demo" });
      store.updateAgentTelemetry(id, { activity: "running", lastTool: "npm test" });
      return;
    }

    if (agent.state === "failed" || agent.state === "failed_idle") {
      // Recall failed agent for a retry pass
      store.recallAgent(id);
      cursor.cycle++;
      store.pushAgentText(id, `Retrying pass #${cursor.cycle}: applying fix...`, { source: "demo" });
      store.updateAgentTelemetry(id, { activity: "editing", lastTool: "apply_patch" });
      return;
    }

    if (agent.state === "completed" || agent.state === "resting") {
      // Recall completed agent for follow-up work
      store.recallAgent(id);
      cursor.cycle++;
      cursor.lineIndex = 0;
      store.pushAgentText(id, `Follow-up pass #${cursor.cycle}: ${role.lines[0]}`, { source: "demo" });
      store.updateAgentTelemetry(id, { activity: "reading", lastTool: "rg --files" });
      cursor.lineIndex = 1;
      return;
    }

    // Active working agent
    if (cursor.lineIndex < role.lines.length) {
      const line = role.lines[cursor.lineIndex];
      const nextAct = ["reading", "editing", "running"][cursor.lineIndex % 3];
      cursor.lineIndex++;
      store.pushAgentText(id, line, { source: "demo" });
      store.updateAgentTelemetry(id, {
        activity: nextAct,
        tokens: { mode: "add", input: 950, output: 420, cached: 300 },
      });
      return;
    }

    // End of script lines: mostly complete, occasionally simulate a stall or failure when count >= 6
    const mod = (tickIndex + cursor.cycle) % 7;
    if (count >= 8 && mod === 0) {
      store.setAgentState(id, "stalled");
    } else if (count >= 6 && mod === 1) {
      store.failAgent(id, "Transient timeout waiting for upstream check");
    } else {
      store.completeAgent(id, role.final);
    }
  }

  function start() {
    seedInitialAgents();
    if (timer) return;
    timer = setInterval(step, effectiveTickMs);
    if (typeof timer.unref === "function") timer.unref();
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  return {
    start,
    stop,
    step,
    getAgentCount: () => count,
  };
}
