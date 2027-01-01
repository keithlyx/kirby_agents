import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createSessionStore } from "../../server/session-store.mjs";
import { createClaudeCodeAdapter } from "../../server/adapters/claude-code.mjs";
import { createGeminiCliAdapter } from "../../server/adapters/gemini-cli.mjs";
import { ALL_SESSIONS_ID, createMultiHarnessAdapter } from "../../server/adapters/multi-harness.mjs";
import { checkStoreSnapshotInvariants } from "../../server/lifecycle-spec.mjs";

function makeTmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeClaudeFixture(rootDir, { project = "-work-shared-app", sessionId = "cc-session-1", sharedFile = "/work/shared-app/src/index.ts" } = {}) {
  const projDir = path.join(rootDir, project);
  fs.mkdirSync(path.join(projDir, sessionId, "subagents"), { recursive: true });
  const rootFile = path.join(projDir, `${sessionId}.jsonl`);
  const records = [
    {
      type: "user",
      sessionId,
      cwd: "/work/shared-app",
      message: { role: "user", content: "Refactor auth module" },
    },
    {
      type: "assistant",
      sessionId,
      cwd: "/work/shared-app",
      message: {
        usage: { input_tokens: 1200, output_tokens: 340, cache_read_input_tokens: 500 },
        content: [
          { type: "text", text: "Editing index.ts now." },
          { type: "tool_use", id: "toolu_1", name: "Edit", input: { file_path: sharedFile } },
          { type: "tool_use", id: "toolu_2", name: "Task", input: { description: "Audit tests", prompt: "Check unit tests" } },
        ],
      },
    },
  ];
  fs.writeFileSync(rootFile, records.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
  fs.writeFileSync(
    path.join(projDir, sessionId, "subagents", "sub-worker-1.jsonl"),
    JSON.stringify({
      type: "assistant",
      sessionId,
      cwd: "/work/shared-app",
      message: { content: [{ type: "text", text: "Subagent checking tests" }] },
    }) + "\n",
    "utf8"
  );
  return rootFile;
}

function writeGeminiFixture(rootDir, { project = "shared-app", sessionId = "gem-session-1", sharedFile = "/work/shared-app/src/index.ts" } = {}) {
  const chatsDir = path.join(rootDir, project, "chats");
  fs.mkdirSync(chatsDir, { recursive: true });
  const file = path.join(chatsDir, `session-${sessionId}.json`);
  const data = {
    sessionId,
    messages: [
      { type: "user", content: "Update shared index exports" },
      {
        type: "gemini",
        content: "Replacing exports in index.ts",
        tokens: { input: 2400, output: 600, cached: 300, total: 3000 },
        toolCalls: [
          { name: "replace", args: { file_path: sharedFile }, status: "ok" },
        ],
      },
    ],
  };
  fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf8");
  return file;
}

test("claude-code adapter discovers JSONL, subagents, files, and exact usage tokens", () => {
  const tmp = makeTmpDir("kirby-cc-");
  try {
    writeClaudeFixture(tmp);
    const store = createSessionStore();
    const adapter = createClaudeCodeAdapter({ store, projectsDir: tmp });
    const sessions = adapter.listRootSessions();
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].harness, "claude-code");

    adapter.poll();
    const snap = store.getSnapshot();
    assert.equal(snap.agents.length, 3); // root + Task spawn + subagent JSONL
    const root = snap.agents.find((a) => a.id.startsWith("cc-session1") || a.tokens.total > 0);
    assert.ok(root);
    assert.equal(root.tokens.input, 1200);
    assert.equal(root.tokens.output, 340);
    assert.equal(root.resumeCommand, "claude --resume cc-session-1");
    assert.deepEqual(root.editingFiles, ["shared-app/src/index.ts"]);
    assert.deepEqual(checkStoreSnapshotInvariants(snap), []);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("gemini-cli adapter parses session JSON, toolCalls, files, and token counts", () => {
  const tmp = makeTmpDir("kirby-gem-");
  try {
    writeGeminiFixture(tmp);
    const store = createSessionStore();
    const adapter = createGeminiCliAdapter({ store, rootDir: tmp });
    const sessions = adapter.listRootSessions();
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].harness, "gemini-cli");

    adapter.poll();
    const snap = store.getSnapshot();
    assert.equal(snap.agents.length, 1);
    assert.equal(snap.agents[0].harness, "gemini-cli");
    assert.equal(snap.agents[0].tokens.total, 3000);
    assert.equal(snap.agents[0].resumeCommand, "gemini --resume gem-session-1");
    assert.deepEqual(snap.agents[0].editingFiles, ["shared-app/src/index.ts"]);
    assert.deepEqual(checkStoreSnapshotInvariants(snap), []);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("multi-harness All-Town mode combines Claude Code + Gemini CLI and surfaces cross-harness collisions", () => {
  const ccTmp = makeTmpDir("kirby-all-cc-");
  const gemTmp = makeTmpDir("kirby-all-gem-");
  const emptyDir = makeTmpDir("kirby-all-empty-");
  try {
    const sharedFile = "/work/shared-app/src/index.ts";
    writeClaudeFixture(ccTmp, { sharedFile });
    writeGeminiFixture(gemTmp, { sharedFile });

    const store = createSessionStore();
    const multi = createMultiHarnessAdapter({
      store,
      harness: "auto",
      sessionsDir: emptyDir,
      antigravityDir: emptyDir,
      opencodeDir: emptyDir,
      claudeDir: ccTmp,
      geminiDir: gemTmp,
      allSessions: true,
    });

    const list = multi.listRootSessions();
    assert.equal(list[0].id, ALL_SESSIONS_ID);
    multi.poll();

    const snap = store.getSnapshot();
    assert.equal(snap.sessionId, ALL_SESSIONS_ID);
    assert.ok(snap.agents.some((a) => a.harness === "claude-code"));
    assert.ok(snap.agents.some((a) => a.harness === "gemini-cli"));
    assert.ok(snap.collisions.some((c) => c.file === "shared-app/src/index.ts" && c.agentIds.length >= 2));
    assert.deepEqual(checkStoreSnapshotInvariants(snap), []);

    // Switch back to single session cleanly
    const single = multi.selectRootSession("gem-session-1");
    assert.equal(single.ok, true);
    assert.equal(multi.isAllSessionsMode(), false);
    assert.equal(store.getSnapshot().agents.length, 1);
    assert.equal(store.getSnapshot().agents[0].harness, "gemini-cli");
  } finally {
    fs.rmSync(ccTmp, { recursive: true, force: true });
    fs.rmSync(gemTmp, { recursive: true, force: true });
    fs.rmSync(emptyDir, { recursive: true, force: true });
  }
});

test("All-Town scopes short-ID collisions and releases only the transcript workers of removed sessions", (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const geminiDir = makeTmpDir("kirby-all-membership-");
  t.after(() => fs.rmSync(geminiDir, { recursive: true, force: true }));
  const store = createSessionStore();
  const town = createMultiHarnessAdapter({ store, harness: "gemini-cli", geminiDir, allSessions: true });
  const first = "session-a-12345678";
  const second = "session-b-12345678";
  const third = "session-c-12345678";
  const firstFile = writeGeminiFixture(geminiDir, { sessionId: first });
  const secondFile = writeGeminiFixture(geminiDir, { sessionId: second });
  writeGeminiFixture(geminiDir, { sessionId: third });
  town.poll();
  const initial = store.getSnapshot();
  assert.equal(initial.agents.length, 3);
  assert.equal(new Set(initial.agents.map((agent) => agent.id)).size, 3);
  const hookWorker = initial.agents.find((agent) => agent.threadId === first);
  town.ingestHook({ harness: "gemini-cli", session_id: first, hook_event_name: "PermissionRequest" });

  fs.unlinkSync(firstFile);
  fs.unlinkSync(secondFile);
  now += 5_001;
  town.poll();

  const after = store.getSnapshot();
  assert.deepEqual(after.agents.map((agent) => agent.threadId).sort(), [first, third]);
  assert.match(after.sessionLabel, /1 transcript.*live hooks/);
  assert.equal(after.agents.find((agent) => agent.id === hookWorker.id).needsApproval, true);
  assert.ok(after.collisions.every((collision) => collision.agentIds.every(
    (id) => after.agents.some((agent) => agent.id === id),
  )));
});

for (const harness of ["claude-code", "antigravity", "opencode"]) {
  test(`${harness} does not count retained hook worker transcript usage twice after switching sessions`, (t) => {
    const dir = makeTmpDir("kirby-transcript-switch-");
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const store = createSessionStore();
    function writeSession(id) {
      if (harness === "claude-code") {
        const project = path.join(dir, "project");
        fs.mkdirSync(project, { recursive: true });
        const file = path.join(project, `${id}.jsonl`);
        const record = { type: "assistant", sessionId: id, message: { usage: { input_tokens: 10, output_tokens: 10 } } };
        fs.writeFileSync(file, JSON.stringify(record) + "\n");
        return () => fs.appendFileSync(file, JSON.stringify(record) + "\n");
      }
      if (harness === "antigravity") {
        const folder = path.join(dir, id);
        fs.mkdirSync(folder, { recursive: true });
        const file = path.join(folder, "transcript.jsonl");
        const records = [
          { step_index: 0, type: "USER_INPUT", content: "a".repeat(40) },
          { step_index: 1, type: "PLANNER_RESPONSE", content: "b".repeat(40) },
        ];
        fs.writeFileSync(file, records.map((record) => JSON.stringify(record)).join("\n") + "\n");
        return () => fs.appendFileSync(file, JSON.stringify({ step_index: 2, type: "USER_INPUT", content: "c".repeat(40) }) + "\n");
      }
      const storage = path.join(dir, "storage");
      const sessions = path.join(storage, "session");
      const messages = path.join(storage, "message", id);
      fs.mkdirSync(sessions, { recursive: true });
      fs.mkdirSync(messages, { recursive: true });
      fs.writeFileSync(path.join(sessions, `${id}.json`), JSON.stringify({ id, title: id }));
      function writeMessage(index) {
        const msgId = `${id}-message-${index}`;
        fs.writeFileSync(path.join(messages, `${msgId}.json`), JSON.stringify({
          id: msgId, role: "assistant", tokens: { input: 10, output: 10 }, time: { created: index },
        }));
      }
      writeMessage(1);
      return () => writeMessage(2);
    }
    const append = writeSession("session-a");
    writeSession("session-b");
    const town = createMultiHarnessAdapter({
      store, harness, claudeDir: dir, antigravityDir: dir, opencodeDir: dir,
    });
    t.after(() => town.stop());
    town.ingestHook({ harness, session_id: "session-a", hook_event_name: "SessionStart" });
    assert.equal(town.selectRootSession("session-a").ok, true);
    const worker = () => store.getSnapshot().agents.find((agent) => agent.threadId === "session-a");
    assert.equal(worker().tokens.input, 10);
    assert.equal(worker().tokens.output, 10);
    assert.equal(town.selectRootSession("session-b").ok, true);
    append();
    assert.equal(town.selectRootSession("session-a").ok, true);
    assert.equal(worker().tokens.input, 20);
    assert.equal(worker().tokens.output, harness === "antigravity" ? 10 : 20);
    town.poll();
    assert.equal(worker().tokens.input, 20);
    assert.equal(worker().tokens.output, harness === "antigravity" ? 10 : 20);
  });
}
