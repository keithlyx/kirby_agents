import test from "node:test";
import assert from "node:assert/strict";
import { createCodexJsonlAdapter } from "../../server/adapters/codex-jsonl.mjs";
import { createSessionStore } from "../../server/session-store.mjs";

function fixture() {
  const store = createSessionStore({ outputThrottleMs: 0 });
  const agent = store.spawnAgent({ id: "agent", threadId: "thread", name: "worker" });
  const adapter = createCodexJsonlAdapter({ store });
  const event = (type, turn_id, extra = {}) => JSON.stringify({
    timestamp: "2026-12-31T17:24:39.000Z",
    type: "event_msg",
    payload: { type, turn_id, ...extra },
  });
  const child = (type, turn, extra) => adapter.processAgentLine(agent, event(type, turn, extra));
  return { store, agent, adapter, event, child };
}

test("Codex resumes completed and interrupted workers on a new task_started", () => {
  const { agent, child } = fixture();
  child("task_started", "one");
  child("task_complete", "one");
  assert.equal(agent.state, "completed");
  child("task_started", "two");
  assert.equal(agent.state, "working");
  child("turn_aborted", "two", { reason: "interrupted" });
  assert.equal(agent.state, "failed");
  assert.equal(agent.lastError, "interrupted");
  child("task_started", "three");
  assert.equal(agent.state, "working");
  assert.equal(agent.lastError, "");
  child("task_complete", "three");
  assert.equal(agent.state, "completed");
});

test("late events from earlier Codex turns cannot change the current turn", () => {
  const { agent, child } = fixture();
  child("task_started", "one");
  child("task_complete", "one");
  child("task_started", "two");
  child("turn_aborted", "one", { reason: "interrupted" });
  assert.equal(agent.state, "working");
  child("turn_aborted", "two", { reason: "interrupted" });
  assert.equal(agent.state, "failed");
  child("task_complete", "two");
  assert.equal(agent.state, "failed");
});

test("a parent interruption does not fail unrelated child turns", () => {
  const { agent, adapter, event } = fixture();
  adapter.processRootLine(event("turn_aborted", "parent", { reason: "interrupted" }));
  assert.equal(agent.state, "working");
});
