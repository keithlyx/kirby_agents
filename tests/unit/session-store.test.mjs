import test from "node:test";
import assert from "node:assert/strict";

import { createCastAllocator } from "../../server/cast-allocator.mjs";
import { createSessionStore } from "../../server/session-store.mjs";

function createMockSseRes() {
  const events = [];
  return {
    events,
    write(chunk) {
      const line = String(chunk).trim();
      if (line.startsWith("data: ")) {
        events.push(JSON.parse(line.slice(6)));
      }
    },
    end() {},
  };
}

test("spawnAgent assigns sticky character and emits spawn + snapshot payloads", () => {
  const store = createSessionStore({ castAllocator: createCastAllocator() });
  const client = createMockSseRes();
  store.addSseClient(client);

  assert.equal(client.events.length, 1);
  assert.equal(client.events[0].type, "snapshot");
  assert.equal(client.events[0].coordinator.id, "kirby");
  assert.equal(client.events[0].coordinator.displayName, "Kirby");

  const a1 = store.spawnAgent({
    id: "ag-01",
    name: "scout",
    threadId: "thread-01",
    task: "Inspect cast roster",
  });

  assert.equal(a1.character.slot, 1);
  assert.equal(a1.character.id, "bandana-waddle-dee");
  assert.equal(a1.character.displayName, "Bandana Waddle Dee");

  const spawnEv = client.events.find(e => e.type === "spawn");
  assert.ok(spawnEv);
  assert.equal(spawnEv.id, "ag-01");
  assert.equal(spawnEv.character.id, "bandana-waddle-dee");
  assert.equal(spawnEv.character.displayName, "Bandana Waddle Dee");
  assert.equal(spawnEv.character.badge, "#01");

  // Duplicate spawn is idempotent
  const again = store.spawnAgent({ id: "ag-01", name: "scout-dup" });
  assert.equal(again, a1);
  assert.equal(client.events.filter(e => e.type === "spawn").length, 1);

  // updateTask broadcasts task event only when changed
  assert.equal(store.updateTask("ag-01", "Inspect cast roster"), false);
  assert.equal(store.updateTask("ag-01", "Verify 30 sprite sheets"), true);
  const taskEv = client.events.find(e => e.type === "task");
  assert.equal(taskEv.task, "Verify 30 sprite sheets");

  const snap = store.getSnapshot();
  assert.equal(snap.agents.length, 1);
  assert.equal(snap.agents[0].character.id, "bandana-waddle-dee");
  assert.equal(snap.agents[0].task, "Verify 30 sprite sheets");
});

test("pushAgentText suppresses cross-channel twins within 1000ms and task_complete echo", () => {
  const store = createSessionStore({ outputThrottleMs: 0 });
  const client = createMockSseRes();
  store.addSseClient(client);
  store.spawnAgent({ id: "ag-dedupe", name: "builder" });

  // First message from response_item
  assert.equal(
    store.pushAgentText("ag-dedupe", "All tests green.", { at: 10000, now: 10000, source: "response_item" }),
    true
  );
  // Cross-channel twin from agent_message within 1000ms -> suppressed
  assert.equal(
    store.pushAgentText("ag-dedupe", "All tests green.", { at: 10400, now: 10400, source: "agent_message" }),
    false
  );
  // task_complete echo of identical last message -> suppressed
  assert.equal(
    store.pushAgentText("ag-dedupe", "All tests green.", { at: 15000, now: 15000, source: "task_complete" }),
    false
  );
  // Real repeated message from another channel > 1000ms later -> preserved
  assert.equal(
    store.pushAgentText("ag-dedupe", "All tests green.", { at: 12000, now: 12000, source: "agent_message" }),
    true
  );

  const agent = store.getAgent("ag-dedupe");
  assert.deepEqual(agent.history, ["All tests green.", "All tests green."]);
});

test("pushAgentText throttles output events by 450ms while pushing progress immediately", () => {
  const store = createSessionStore({ outputThrottleMs: 450, maxHistory: 3, maxText: 12 });
  const client = createMockSseRes();
  store.addSseClient(client);
  store.spawnAgent({ id: "ag-stream", name: "streamer" });

  store.pushAgentText("ag-stream", "msg-1", { now: 1000 });
  store.pushAgentText("ag-stream", "msg-2", { now: 1100 }); // < 450ms -> progress yes, output throttled
  store.pushAgentText("ag-stream", "msg-3", { now: 1300 }); // < 450ms -> progress yes, output throttled
  store.pushAgentText("ag-stream", "0123456789ABCDEF", { now: 1500 }); // >= 450ms -> output emitted, truncated to 12 chars

  const progressEvents = client.events.filter(e => e.type === "progress");
  const outputEvents = client.events.filter(e => e.type === "output");

  assert.equal(progressEvents.length, 4);
  assert.equal(outputEvents.length, 2);
  assert.equal(outputEvents[0].text, "msg-1");
  assert.equal(outputEvents[1].text, "456789ABCDEF");

  // maxHistory cap keeps only last 3 entries
  assert.deepEqual(store.getAgent("ag-stream").history, ["msg-2", "msg-3", "0123456789ABCDEF"]);
});

test("lifecycle transitions: complete, fail immunity, recall, and stall watchdog + recovery", () => {
  const store = createSessionStore({ stallTimeoutMs: 5000, outputThrottleMs: 0 });
  const client = createMockSseRes();
  store.addSseClient(client);

  store.spawnAgent({ id: "ag-stall", name: "observer", spawnedAt: 1000, lastActivityAt: 1000 });
  store.spawnAgent({ id: "ag-fail", name: "tester", spawnedAt: 1000, lastActivityAt: 1000 });

  // Before timeout: no stalls
  assert.deepEqual(store.checkStalls(5500), []);
  assert.equal(store.getAgent("ag-stall").state, "working");

  // Past stallTimeoutMs: both working agents transition to stalled
  const stalled = store.checkStalls(6200);
  assert.deepEqual(stalled.sort(), ["ag-fail", "ag-stall"]);
  assert.equal(store.getAgent("ag-stall").state, "stalled");
  assert.ok(client.events.some(e => e.type === "state" && e.id === "ag-stall" && e.state === "stalled"));

  // New text recovers stalled agent back to working
  store.pushAgentText("ag-stall", "Back online with fresh output!", { now: 7000 });
  assert.equal(store.getAgent("ag-stall").state, "working");
  assert.ok(client.events.some(e => e.type === "state" && e.id === "ag-stall" && e.state === "working" && e.recovered === true));

  // Complete works cleanly
  assert.equal(store.completeAgent("ag-stall", "Done!"), true);
  assert.equal(store.getAgent("ag-stall").state, "completed");

  // Fail works cleanly and blocks late completeAgent
  assert.equal(store.failAgent("ag-fail", "assertion failed"), true);
  assert.equal(store.getAgent("ag-fail").state, "failed");
  assert.equal(store.completeAgent("ag-fail", "late completion"), false);
  assert.equal(store.getAgent("ag-fail").state, "failed");

  // Recall moves failed agent back to working and emits state="recalled"
  assert.equal(store.recallAgent("ag-fail"), true);
  assert.equal(store.getAgent("ag-fail").state, "working");
  assert.ok(client.events.some(e => e.type === "state" && e.id === "ag-fail" && e.state === "recalled"));

  // resetSession clears agents and resets cast allocator
  store.resetSession({ sessionId: "sess-2", sessionLabel: "Next", sessionActive: true });
  assert.equal(store.getSnapshot().agents.length, 0);
  assert.equal(store.getSnapshot().sessionId, "sess-2");
  assert.ok(client.events.some(e => e.type === "reset"));
});
