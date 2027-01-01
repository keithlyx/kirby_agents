import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createSessionStore } from "../../server/session-store.mjs";
import { createAntigravityAdapter, unwrapUserRequest } from "../../server/adapters/antigravity.mjs";
import { createOpenCodeAdapter } from "../../server/adapters/opencode.mjs";
import { createMultiHarnessAdapter } from "../../server/adapters/multi-harness.mjs";
import { createCodexJsonlAdapter } from "../../server/adapters/codex-jsonl.mjs";
import { classifyToolActivity, checkStoreSnapshotInvariants } from "../../server/lifecycle-spec.mjs";

function mkTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("classifyToolActivity maps Codex, Antigravity, and OpenCode V1/V2 tool names", () => {
  assert.equal(classifyToolActivity("view_file"), "reading");
  assert.equal(classifyToolActivity("grep_search"), "reading");
  assert.equal(classifyToolActivity("read"), "reading");
  assert.equal(classifyToolActivity("replace_file_content"), "editing");
  assert.equal(classifyToolActivity("apply_patch"), "editing");
  assert.equal(classifyToolActivity("write_to_file"), "editing");
  assert.equal(classifyToolActivity("run_command"), "running");
  assert.equal(classifyToolActivity("bash"), "running");
  assert.equal(classifyToolActivity("shell"), "running");
  assert.equal(classifyToolActivity("ask_question"), "waiting");
});

test("session-store tracks deliverables inbox and active file collisions", () => {
  const store = createSessionStore();
  store.spawnAgent({ id: "a1", name: "Builder", filesTouched: ["src/app.js", "src/util.js"] });
  store.spawnAgent({ id: "a2", name: "Tester", filesTouched: ["src/app.js"] });

  const cols = store.getFileCollisions();
  assert.equal(cols.length, 1);
  assert.equal(cols[0].file, "src/app.js");
  assert.deepEqual(cols[0].agentIds, ["a1", "a2"]);

  store.updateAgentTelemetry("a1", {
    activity: "editing",
    tokens: { input: 1000, output: 200, cached: 50 },
    files: ["src/extra.js"],
  });
  store.completeAgent("a1", "Shipped src/app.js cleanly");
  assert.equal(store.getFileCollisions().length, 0, "completed agent should no longer collide");

  const dlv = store.getDeliverables();
  assert.equal(dlv.length, 1);
  assert.equal(dlv[0].status, "completed");
  assert.equal(dlv[0].tokensTotal, 1200);
  assert.ok(dlv[0].files.includes("src/extra.js"));
  assert.deepEqual(checkStoreSnapshotInvariants(store.getSnapshot()), []);
});

test("unwrapUserRequest removes XML metadata envelopes", () => {
  const raw = "<USER_REQUEST>\nFix drawer overflow\n</USER_REQUEST>\n<ADDITIONAL_METADATA>time</ADDITIONAL_METADATA>";
  assert.equal(unwrapUserRequest(raw), "Fix drawer overflow");
});

test("antigravity adapter parses transcript.jsonl, rejects foreign JSONL, extracts files/tools/subagents", () => {
  const dir = mkTempDir("kirby-agv-");
  try {
    const convId = "12345678-aaaa-bbbb-cccc-000000000001";
    const logDir = path.join(dir, convId, ".system_generated", "logs");
    fs.mkdirSync(logDir, { recursive: true });
    const transcript = path.join(logDir, "transcript.jsonl");
    const lines = [
      {
        step_index: 0,
        source: "USER_EXPLICIT",
        type: "USER_INPUT",
        created_at: "2026-12-29T10:00:00Z",
        content: "<USER_REQUEST>Build practical telemetry</USER_REQUEST>",
      },
      {
        step_index: 1,
        source: "MODEL",
        type: "PLANNER_RESPONSE",
        created_at: "2026-12-29T10:00:05Z",
        thinking: "Checking store schema",
        content: "Inspecting session store now.",
        tool_calls: [
          { name: "replace_file_content", args: { TargetFile: "/repo/server/session-store.mjs" } },
          {
            name: "invoke_subagent",
            args: {
              Subagents: [{ Role: "Log Auditor", TypeName: "research", Prompt: "Check schemas" }],
            },
          },
        ],
      },
      {
        step_index: 2,
        source: "SYSTEM",
        type: "GREP_SEARCH",
        status: "DONE",
        created_at: "2026-12-29T10:00:08Z",
        content: "Found 3 matches in server/session-store.mjs",
        truncated_fields: ["content"],
      },
    ];
    fs.writeFileSync(transcript, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");

    // Foreign JSONL without step_index should be ignored
    const foreignDir = path.join(dir, "foreign", ".system_generated", "logs");
    fs.mkdirSync(foreignDir, { recursive: true });
    fs.writeFileSync(path.join(foreignDir, "transcript.jsonl"), JSON.stringify({ hello: "world" }) + "\n");

    const store = createSessionStore();
    const adapter = createAntigravityAdapter({ store, roots: [dir] });
    const sessions = adapter.listRootSessions();
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].harness, "antigravity");

    adapter.poll();
    const snap = store.getSnapshot();
    assert.equal(snap.agents.length, 2, "root + spawned subagent should appear");
    const root = snap.agents.find((a) => a.name === "Antigravity");
    assert.ok(root);
    assert.equal(root.harness, "antigravity");
    assert.equal(root.resumeCommand, `agy --conversation ${convId}`);
    assert.ok(root.filesTouched.some((f) => f.includes("session-store.mjs")));
    assert.ok(root.tokens.total > 0);
    assert.ok(root.history.some((h) => h.includes("[truncated]")));
    assert.deepEqual(checkStoreSnapshotInvariants(snap), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("opencode adapter reads JSON flat-file storage (V1 + V2 tools, subagent parentID, exact tokens)", () => {
  const dir = mkTempDir("kirby-oc-");
  try {
    const sesDir = path.join(dir, "storage", "session", "proj1");
    const msgRootDir = path.join(dir, "storage", "message", "ses_root");
    const msgSubDir = path.join(dir, "storage", "message", "ses_sub");
    const part1 = path.join(dir, "storage", "part", "msg_1");
    const part2 = path.join(dir, "storage", "part", "msg_2");
    fs.mkdirSync(sesDir, { recursive: true });
    fs.mkdirSync(msgRootDir, { recursive: true });
    fs.mkdirSync(msgSubDir, { recursive: true });
    fs.mkdirSync(part1, { recursive: true });
    fs.mkdirSync(part2, { recursive: true });

    fs.writeFileSync(path.join(sesDir, "ses_root.json"), JSON.stringify({
      id: "ses_root",
      title: "Refactor roster",
      directory: "/work/kirby_agents",
      time: { created: 1000, updated: 5000 },
    }));
    fs.writeFileSync(path.join(sesDir, "ses_sub.json"), JSON.stringify({
      id: "ses_sub",
      parentID: "ses_root",
      title: "Write tests",
      agent: "tester",
      directory: "/work/kirby_agents",
      time: { created: 2000, updated: 5500 },
    }));

    fs.writeFileSync(path.join(msgRootDir, "msg_1.json"), JSON.stringify({
      id: "msg_1",
      role: "assistant",
      finish: "tool-calls",
      tokens: { input: 4200, output: 800, cache: { read: 1000, write: 0 } },
      time: { created: 1500 },
    }));
    fs.writeFileSync(path.join(part1, "prt_1.json"), JSON.stringify({
      id: "prt_1",
      type: "tool",
      tool: "edit",
      state: { status: "completed", input: { path: "public/js/roster.js" } },
      time: { start: 1501 },
    }));
    fs.writeFileSync(path.join(msgSubDir, "msg_2.json"), JSON.stringify({
      id: "msg_2",
      role: "assistant",
      finish: "stop",
      tokens: { input: 1200, output: 300 },
      time: { created: 2500 },
    }));
    fs.writeFileSync(path.join(part2, "prt_2.json"), JSON.stringify({
      id: "prt_2",
      type: "text",
      text: "All unit tests green.",
      time: { start: 2501 },
    }));

    const store = createSessionStore();
    const adapter = createOpenCodeAdapter({ store, dataDir: dir });
    const roots = adapter.listRootSessions();
    assert.equal(roots.length, 1);
    assert.equal(roots[0].id, "ses_root");

    adapter.poll();
    const snap = store.getSnapshot();
    assert.equal(snap.agents.length, 2);
    const rootAgent = snap.agents.find((a) => a.threadId === "ses_root");
    const subAgent = snap.agents.find((a) => a.threadId === "ses_sub");
    assert.ok(rootAgent && subAgent);
    assert.equal(rootAgent.harness, "opencode");
    assert.equal(rootAgent.activity, "editing");
    assert.equal(rootAgent.tokens.total, 5000);
    assert.ok(rootAgent.filesTouched.includes("public/js/roster.js"));
    assert.equal(subAgent.state, "completed");
    assert.equal(subAgent.resumeCommand, "opencode -s ses_sub");
    assert.equal(snap.deliverables.length, 1);
    assert.deepEqual(checkStoreSnapshotInvariants(snap), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("codex-jsonl extracts tool activity, filesTouched, and token_count telemetry", (t) => {
  const sessionsDir = mkTempDir("kirby-cdx-");
  t.after(() => fs.rmSync(sessionsDir, { recursive: true, force: true }));
  const store = createSessionStore();
  const adapter = createCodexJsonlAdapter({ store, sessionsDir });
  const agent = store.spawnAgent({ id: "ag-test", name: "Builder", threadId: "t-1", harness: "codex" });

  adapter.processAgentLine(agent, JSON.stringify({
    type: "response_item",
    timestamp: "2026-12-29T10:00:00Z",
    payload: {
      type: "function_call",
      name: "apply_patch",
      arguments: JSON.stringify({ path: "server/server.mjs" }),
    },
  }));
  adapter.processAgentLine(agent, JSON.stringify({
    type: "event_msg",
    timestamp: "2026-12-29T10:00:05Z",
    payload: {
      type: "token_count",
      info: {
        total_token_usage: { input_tokens: 9000, output_tokens: 1500, cached_input_tokens: 2000, total_tokens: 10500 },
        model_context_window: 128000,
      },
    },
  }));

  const updated = store.getAgent("ag-test");
  assert.equal(updated.activity, "editing");
  assert.equal(updated.lastTool, "apply_patch");
  assert.ok(updated.filesTouched.includes("server/server.mjs"));
  assert.equal(updated.tokens.total, 10500);
  assert.equal(updated.tokens.contextLimit, 128000);
});

test("multi-harness coordinator discovers and switches across Codex, Antigravity, and OpenCode", () => {
  const agvDir = mkTempDir("kirby-mh-agv-");
  const ocDir = mkTempDir("kirby-mh-oc-");
  const cdxDir = mkTempDir("kirby-mh-cdx-");
  try {
    // Seed 1 Antigravity session
    const agvLogs = path.join(agvDir, "conv-999", ".system_generated", "logs");
    fs.mkdirSync(agvLogs, { recursive: true });
    fs.writeFileSync(path.join(agvLogs, "transcript.jsonl"), JSON.stringify({
      step_index: 0,
      type: "USER_INPUT",
      created_at: "2026-12-29T12:00:00Z",
      content: "<USER_REQUEST>AGV task</USER_REQUEST>",
    }) + "\n");

    // Seed 1 OpenCode session
    const ocSes = path.join(ocDir, "storage", "session", "p1");
    fs.mkdirSync(ocSes, { recursive: true });
    fs.writeFileSync(path.join(ocSes, "ses_oc1.json"), JSON.stringify({
      id: "ses_oc1",
      title: "OC task",
      directory: "/work/app",
      time: { created: Date.now() - 1000, updated: Date.now() },
    }));

    const store = createSessionStore();
    const mh = createMultiHarnessAdapter({
      store,
      harness: "auto",
      sessionsDir: cdxDir,
      antigravityDir: agvDir,
      opencodeDir: ocDir,
      claudeDir: cdxDir,
      geminiDir: cdxDir,
    });

    const sessions = mh.listRootSessions();
    const harnesses = new Set(sessions.map((s) => s.harness));
    assert.ok(harnesses.has("antigravity"));
    assert.ok(harnesses.has("opencode"));

    const sw = mh.selectRootSession("conv-999");
    assert.equal(sw.ok, true);
    assert.equal(sw.harness, "antigravity");
    assert.equal(mh.getCurrentHarness(), "antigravity");
  } finally {
    fs.rmSync(agvDir, { recursive: true, force: true });
    fs.rmSync(ocDir, { recursive: true, force: true });
    fs.rmSync(cdxDir, { recursive: true, force: true });
  }
});
