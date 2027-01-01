import assert from "node:assert/strict";
import test from "node:test";

import { createLiveIngestion } from "../../server/live-ingestion.mjs";
import { createSessionStore } from "../../server/session-store.mjs";

test("a transcript view can mutate and withdraw only its own workers", () => {
  const store = createSessionStore();
  const live = createLiveIngestion(store);
  const a = live.createTranscriptView("codex", { sessionId: "root-a" });
  const b = live.createTranscriptView("codex", { sessionId: "root-b" });
  const one = a.store.spawnAgent({ id: "short-a", threadId: "thread-a", task: "First task" });
  const two = b.store.spawnAgent({ id: "short-b", threadId: "thread-b", task: "Second task" });
  live.ingestHook({ hook_event_name: "SessionStart", harness: "gemini-cli", session_id: "hook-worker" });

  assert.equal(a.store.findAgentByThreadId("thread-b"), null);
  assert.equal(a.store.updateTask(two.id, "wrong task"), false);
  assert.equal(a.store.completeAgent(two.id, "wrong completion"), false);
  a.store.failAllActive("transcript error");
  assert.equal(store.getAgent(one.id).state, "failed");
  assert.equal(store.getAgent(two.id).state, "working");
  assert.equal(store.getAgent(two.id).task, "Second task");

  a.store.resetSession({ sessionId: "root-a" });
  assert.equal(store.getAgent(one.id), null);
  assert.ok(store.getAgent(two.id));
  assert.ok(store.getAgent("hook-worker"));
  assert.deepEqual(store.getDeliverables(), []);
});
