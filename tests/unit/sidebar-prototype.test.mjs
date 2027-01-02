import test from "node:test";
import assert from "node:assert/strict";

import { parseArgs, startServer } from "../../server/server.mjs";
import { createSessionStore } from "../../server/session-store.mjs";
import { createDemoSwarmAdapter } from "../../server/adapters/demo-swarm.mjs";
import { checkUiDebugInvariants } from "../../server/lifecycle-spec.mjs";

test("parseArgs parses --scenario sidebar cleanly", () => {
  const opts = parseArgs(["--demo", "--agents", "6", "--scenario", "sidebar"]);
  assert.equal(opts.demo, true);
  assert.equal(opts.agents, 6);
  assert.equal(opts.scenario, "sidebar");
});

test("demo-swarm sidebar scenario seeds 4 bench workers, 1 finishing delivery, and 1 waiting for input", () => {
  const store = createSessionStore({ outputThrottleMs: 0 });
  const demo = createDemoSwarmAdapter({ store, agents: 6, scenario: "sidebar", tickMs: 60000 });
  demo.start();

  const snap = store.getSnapshot();
  assert.equal(snap.agents.length, 6);
  assert.equal(snap.demo, true);

  const benchWorkers = snap.agents.filter((a) => a.state === "working" && !a.needsApproval);
  const finishing = snap.agents.filter((a) => a.state === "completed");
  const waitingInput = snap.agents.filter((a) => a.needsApproval && a.activity === "waiting");

  assert.equal(benchWorkers.length, 4);
  assert.deepEqual(
    benchWorkers.map((a) => a.activity).sort(),
    ["editing", "reading", "running", "thinking"]
  );
  assert.equal(finishing.length, 1);
  assert.equal(finishing[0].name, "Courier");
  assert.ok(finishing[0].completedAt && (Date.now() - finishing[0].completedAt) < 5000);
  assert.equal(waitingInput.length, 1);
  assert.equal(waitingInput[0].name, "Reviewer");

  // Advance several ticks: working agents stay working, reviewer stays waiting at gate
  for (let i = 0; i < 6; i++) demo.step();
  const after = store.getSnapshot();
  assert.equal(after.agents.filter((a) => a.state === "failed" || a.state === "stalled").length, 0);
  assert.equal(after.agents.find((a) => a.id === "demo-06").needsApproval, true);

  demo.stop();
});

test("default demo-swarm >= 12 seeds a waiting-for-approval agent for Star Gate testing", () => {
  const store = createSessionStore({ outputThrottleMs: 0 });
  const demo = createDemoSwarmAdapter({ store, agents: 16, tickMs: 60000 });
  demo.start();
  const snap = store.getSnapshot();
  assert.ok(snap.agents.some((a) => a.needsApproval && a.activity === "waiting"));
  demo.stop();
});

test("checkUiDebugInvariants catches Star Gate slot collisions", () => {
  const violations = checkUiDebugInvariants({
    agentCount: 2,
    activeFilter: "all",
    searchQuery: "",
    rosterCount: 2,
    drawerOpen: false,
    agents: [
      { id: "a1", state: "working", slot: 1, deskIdx: 0, padIdx: -1, restSpotIdx: -1, gateSlotIdx: 0, hasRestSpot: false },
      { id: "a2", state: "working", slot: 2, deskIdx: 1, padIdx: -1, restSpotIdx: -1, gateSlotIdx: 0, hasRestSpot: false },
    ],
  });
  assert.ok(violations.some((v) => v.includes("Star Gate collision on slot 0")));
});

test("parseArgs defaults --harness auto to All-Town mode and supports --single-session", () => {
  assert.equal(parseArgs([]).allSessions, true);
  assert.equal(parseArgs(["--single-session"]).allSessions, false);
  assert.equal(parseArgs(["--harness", "codex"]).allSessions, false);
  assert.equal(parseArgs(["--harness", "codex", "--all-sessions"]).allSessions, true);
});

test("GET /api/doctor returns harness readiness and omits repoRoot in --redact mode", async () => {
  const srv = await startServer({ port: 0, demo: true, agents: 1, redact: true, noSidebar: true, quiet: true });
  try {
    const res = await fetch(`${srv.url}/api/doctor`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.ok(data.harnesses && typeof data.harnesses === "object");
    assert.ok("gemini-cli" in data.harnesses);
    assert.equal("repoRoot" in data, false);
  } finally {
    await srv.close();
  }
});
