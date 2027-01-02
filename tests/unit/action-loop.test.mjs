import assert from "node:assert/strict";
import test from "node:test";

import { buildEditorFileUrl } from "../../public/js/ui-format.js";
import { createSessionStore } from "../../server/session-store.mjs";
import { startServer } from "../../server/server.mjs";

test("buildEditorFileUrl formats valid absolute paths and rejects unsafe or relative inputs", () => {
  assert.equal(buildEditorFileUrl("D:\\proj\\src\\my file.mjs", "vscode"), "vscode://file/D:/proj/src/my%20file.mjs");
  assert.equal(buildEditorFileUrl("/Users/dev/my app/index.js", "cursor"), "cursor://file/Users/dev/my%20app/index.js");
  assert.equal(buildEditorFileUrl("/tmp/a.js", "windsurf"), "windsurf://file/tmp/a.js");
  assert.equal(buildEditorFileUrl("/tmp/a.js", "copy"), "");
  assert.equal(buildEditorFileUrl("/tmp/a.js", "javascript"), "");
  assert.equal(buildEditorFileUrl("relative/path.js", "vscode"), "");
  assert.equal(buildEditorFileUrl("[redacted]/secret.js", "vscode"), "");
  assert.equal(buildEditorFileUrl("/tmp/bad\nfile.js", "vscode"), "");
});

test("store.dismissAgent clears stalled, failed, and approval alerts and rejects healthy workers", () => {
  const store = createSessionStore({ outputThrottleMs: 0 });
  store.spawnAgent({ id: "w-ok", name: "Healthy" });
  store.spawnAgent({ id: "w-stall", name: "Stalled" });
  store.spawnAgent({ id: "w-fail", name: "Failed" });
  store.spawnAgent({ id: "w-gate", name: "Gate", needsApproval: true, approvalPrompt: "Approve?" });

  store.setAgentState("w-stall", "stalled");
  store.failAgent("w-fail", "boom");

  assert.equal(store.dismissAgent("missing").ok, false);
  assert.equal(store.dismissAgent("w-ok").ok, false);

  for (const id of ["w-stall", "w-fail", "w-gate"]) {
    const res = store.dismissAgent(id);
    assert.deepEqual(res, { ok: true, agentId: id, state: "resting" });
    const a = store.getAgent(id);
    assert.equal(a.state, "resting");
    assert.equal(a.activity, "idle");
    assert.equal(a.needsApproval, false);
    assert.equal(a.approvalPrompt, "");
    assert.equal(a.lastError, "");
  }
});

test("POST /api/agents/dismiss handles 200, 400, and 404 cleanly", async () => {
  const srv = await startServer({ port: 0, demo: true, agents: 6, scenario: "hybrid", noSidebar: true, quiet: true });
  try {
    const missingBody = await fetch(`${srv.url}/api/agents/dismiss`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(missingBody.status, 400);

    const notFound = await fetch(`${srv.url}/api/agents/dismiss`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agentId: "does-not-exist" }),
    });
    assert.equal(notFound.status, 404);

    const gateAgent = [...srv.store.agents.values()].find((a) => a.needsApproval);
    assert.ok(gateAgent);
    const okRes = await fetch(`${srv.url}/api/agents/dismiss`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agentId: gateAgent.id }),
    });
    assert.equal(okRes.status, 200);
    const body = await okRes.json();
    assert.deepEqual(body, { ok: true, agentId: gateAgent.id, state: "resting" });
    assert.equal(srv.store.getAgent(gateAgent.id).needsApproval, false);
  } finally {
    await srv.close();
  }
});
