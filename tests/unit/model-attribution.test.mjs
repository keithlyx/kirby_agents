import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createSessionStore } from "../../server/session-store.mjs";
import { createLiveIngestion } from "../../server/live-ingestion.mjs";
import { createClaudeCodeAdapter } from "../../server/adapters/claude-code.mjs";
import { createGeminiCliAdapter } from "../../server/adapters/gemini-cli.mjs";
import { createOpenCodeAdapter } from "../../server/adapters/opencode.mjs";
import { createCodexJsonlAdapter } from "../../server/adapters/codex-jsonl.mjs";

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kirby-model-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function write(dir, relative, data) {
  const file = path.join(dir, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof data === "string" ? data : JSON.stringify(data));
  return file;
}

test("hook and transcript metadata reach snapshots and immediate telemetry without guessing", () => {
  const store = createSessionStore();
  const events = [];
  const unsubscribe = store.addSseClient({ write: (message) => events.push(JSON.parse(message.slice(6))) });
  const live = createLiveIngestion(store);
  live.ingestHook({ hook_event_name: "SubagentStart", harness: "codex", agent_id: "one", agent_name: "gpt-pretend" });
  assert.equal(store.getSnapshot().agents[0].model, null);
  live.ingestHook({ hook_event_name: "PreToolUse", harness: "codex", agent_id: "one", model: "gpt-6-luna" });
  assert.equal(store.getSnapshot().agents[0].model, "gpt-6-luna");
  const view = live.createTranscriptView("codex");
  const worker = view.store.spawnAgent({ id: "one", threadId: "one", model: null });
  view.store.updateAgentTelemetry(worker.id, { model: "gpt-6-next" });
  assert.equal(store.getSnapshot().agents[0].model, "gpt-6-next");
  assert.equal(events.at(-1).model, "gpt-6-next");
  store.updateAgentTelemetry(worker.id, { model: "bad\nsecret" });
  assert.equal(store.getSnapshot().agents[0].model, "gpt-6-next");
  unsubscribe();
});

test("redacted snapshots, spawn events and telemetry omit model identifiers", () => {
  const store = createSessionStore({ redact: true });
  const events = [];
  store.addSseClient({ write: (message) => events.push(JSON.parse(message.slice(6))) });
  store.spawnAgent({ id: "one", model: "private-model" });
  store.updateAgentTelemetry("one", { model: "private-model-v2" });
  assert.equal(store.getSnapshot().agents[0].model, null);
  assert.equal(events.at(-1).model, null);
  assert.ok(!JSON.stringify(events).includes("private-model"));
});

test("Claude, Gemini and OpenCode use explicit assistant model metadata", (t) => {
  const dir = tempDir(t);
  const cases = [
    {
      name: "claude", adapter: (store) => createClaudeCodeAdapter({ store, projectsDir: path.join(dir, "claude") }),
      fixture: () => write(dir, "claude/project/session.jsonl", JSON.stringify({
        type: "assistant", sessionId: "session", message: { model: "claude-test", content: [] },
      }) + "\n"), model: "claude-test",
    },
    {
      name: "gemini", adapter: (store) => createGeminiCliAdapter({ store, rootDir: path.join(dir, "gemini") }),
      fixture: () => write(dir, "gemini/project/chats/session-test.json", {
        sessionId: "test", messages: [{ type: "gemini", model: "gemini-test", content: "Hello" }],
      }), model: "gemini-test",
    },
    {
      name: "opencode", adapter: (store) => createOpenCodeAdapter({ store, dataDir: path.join(dir, "opencode") }),
      fixture: () => {
        write(dir, "opencode/storage/session/project/test.json", { id: "test", time: { created: 1 } });
        write(dir, "opencode/storage/message/test/m1.json", { id: "m1", role: "assistant", modelID: "opencode-test" });
      }, model: "opencode-test",
    },
  ];
  for (const item of cases) {
    item.fixture();
    const store = createSessionStore();
    const adapter = item.adapter(store);
    adapter.poll();
    assert.equal(store.getSnapshot().agents[0]?.model, item.model, item.name);
    adapter.stop();
  }
});

test("Codex subagent turn context supplies the worker model", (t) => {
  const dir = tempDir(t);
  const fixtures = path.resolve("tests/fixtures/codex-sessions");
  fs.cpSync(fixtures, dir, { recursive: true });
  const day = path.join(dir, "2026", "12", "28");
  const sub = fs.readdirSync(day).find((file) => file.includes("55555555"));
  fs.appendFileSync(path.join(day, sub), JSON.stringify({
    timestamp: "2026-12-28T11:00:06Z", type: "turn_context", payload: { model: "gpt-6-luna" },
  }) + "\n");
  const store = createSessionStore();
  const adapter = createCodexJsonlAdapter({ store, sessionsDir: dir });
  adapter.selectRootSession("44444444-4444-4444-8444-444444444444");
  adapter.poll();
  assert.equal(store.getAgent("ag-55556666")?.model, "gpt-6-luna");
  adapter.stop();
});
