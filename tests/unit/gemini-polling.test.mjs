import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createGeminiCliAdapter } from "../../server/adapters/gemini-cli.mjs";
import { createSessionStore } from "../../server/session-store.mjs";

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "kirby-gemini-poll-"));
  const chats = path.join(root, "project", "chats");
  fs.mkdirSync(chats, { recursive: true });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  function write(id, messages) {
    const file = path.join(chats, `session-${id}.json`);
    fs.writeFileSync(file, JSON.stringify({ sessionId: id, messages }));
    return file;
  }
  return { root, chats, write };
}

test("discovery caches file revisions for five seconds while active writes are polled", (t) => {
  const { root, write } = fixture(t);
  const messages = [{ type: "user", content: "hello" }, { type: "gemini", content: "first" }];
  const file = write("one", messages);
  const reads = [];
  const originalRead = fs.readFileSync;
  fs.readFileSync = function (name, ...args) {
    if (String(name).startsWith(root)) reads.push(String(name));
    return originalRead.call(this, name, ...args);
  };
  t.after(() => { fs.readFileSync = originalRead; });
  let time = 1000;
  const store = createSessionStore();
  const adapter = createGeminiCliAdapter({ store, rootDir: root, now: () => time });
  adapter.poll();
  const coldReads = reads.length;
  assert.equal(coldReads, 1, "selected discovery parse is reused");
  adapter.listRootSessions();
  adapter.poll();
  time += 4999;
  adapter.listRootSessions();
  assert.equal(reads.length, coldReads);
  messages.push({ type: "gemini", content: "second" });
  write("one", messages);
  adapter.poll();
  assert.deepEqual(store.getSnapshot().agents[0].history, ["first", "second"]);
  assert.equal(reads.length, coldReads + 1);
  write("two", [{ type: "user", content: "another" }]);
  time += 1;
  assert.deepEqual(adapter.listRootSessions().map((s) => s.id).sort(), ["one", "two"]);
  const refreshedReads = reads.length;
  time += 5000;
  adapter.listRootSessions();
  assert.equal(reads.length, refreshedReads, "unchanged files are not reparsed at expiry");
  fs.unlinkSync(file);
  time += 5000;
  assert.deepEqual(adapter.listRootSessions().map((s) => s.id), ["two"]);
});

test("mutable messages update tool status and token totals without replaying unchanged text", (t) => {
  const { root, write } = fixture(t);
  const messages = [
    { id: "u", type: "user", content: "work" },
    { id: "a", type: "gemini", content: "same", tokens: { input: 10, output: 2, total: 12 },
      toolCalls: [{ name: "replace", args: { file_path: "src/a.js" }, status: "ok" }] },
  ];
  write("one", messages);
  const store = createSessionStore();
  const adapter = createGeminiCliAdapter({ store, rootDir: root });
  adapter.poll();
  const agent = () => store.getSnapshot().agents[0];
  assert.equal(agent().tokens.total, 12);
  messages[1].tokens = { input: 8, output: 4, total: 12 };
  messages[1].toolCalls[0].status = "error";
  messages[1].toolCalls[0].result = "failed";
  write("one", messages);
  adapter.poll();
  assert.deepEqual(agent().history, ["same", "replace error: failed"]);
  assert.equal(agent().tokens.input, 8);
  assert.equal(agent().tokens.output, 4);
  adapter.poll();
  assert.deepEqual(agent().history, ["same", "replace error: failed"]);
  /** @type {any[]} */ (messages).push({ type: "gemini", content: "same", tokens: { input: 3, output: 1, total: 4 } });
  write("one", messages);
  adapter.poll();
  assert.deepEqual(agent().history, ["same", "replace error: failed", "same"]);
  assert.equal(agent().tokens.total, 16);
});

test("truncation, replacement and failed reads reconcile on a later poll", (t) => {
  const { root, write } = fixture(t);
  const first = { id: "a", type: "gemini", content: "first", tokens: { input: 5, total: 5 } };
  const second = { id: "b", type: "gemini", content: "second", tokens: { input: 7, total: 7 } };
  const file = write("one", [first, second]);
  const store = createSessionStore();
  const adapter = createGeminiCliAdapter({ store, rootDir: root });
  adapter.poll();
  const agent = () => store.getSnapshot().agents[0];
  write("one", [first]);
  adapter.poll();
  assert.equal(agent().tokens.total, 5);
  assert.deepEqual(agent().history, ["first", "second"]);
  fs.writeFileSync(file, "{");
  adapter.poll();
  assert.equal(agent().tokens.total, 5);
  write("one", [first, { ...second, id: "c", content: "replacement" }]);
  const originalRead = fs.readFileSync;
  let fail = true;
  fs.readFileSync = function (name, ...args) {
    if (String(name) === file && fail) { fail = false; throw new Error("temporary"); }
    return originalRead.call(this, name, ...args);
  };
  try {
    adapter.poll();
    assert.equal(agent().tokens.total, 5);
    adapter.poll();
    assert.equal(agent().tokens.total, 12);
    assert.deepEqual(agent().history, ["first", "second", "replacement"]);
  } finally {
    fs.readFileSync = originalRead;
  }
});

test("an active snapshot recovers after an invalid discovery refresh", (t) => {
  const { root, write } = fixture(t);
  const messages = [{ type: "gemini", content: "first" }];
  const file = write("one", messages);
  let time = 0;
  const store = createSessionStore();
  const adapter = createGeminiCliAdapter({ store, rootDir: root, now: () => time });
  adapter.poll();
  fs.writeFileSync(file, "{");
  time = 5000;
  adapter.poll();
  messages.push({ type: "gemini", content: "recovered" });
  write("one", messages);
  adapter.poll();
  assert.deepEqual(store.getSnapshot().agents[0].history, ["first", "recovered"]);
  assert.equal(adapter.listRootSessions()[0].id, "one");
});

test("replacement snapshots reconcile messages without IDs by position", (t) => {
  const { root, write } = fixture(t);
  const first = { type: "gemini", content: "repeat", tokens: { input: 3 } };
  const second = { type: "gemini", content: "repeat", tokens: { input: 4 } };
  const file = write("one", [first, second]);
  const store = createSessionStore();
  const adapter = createGeminiCliAdapter({ store, rootDir: root });
  adapter.poll();
  assert.deepEqual(store.getSnapshot().agents[0].history, ["repeat", "repeat"]);
  fs.renameSync(file, file + ".old");
  write("one", [first, { ...second, content: "revised", tokens: { input: 1 } }]);
  adapter.poll();
  const agent = store.getSnapshot().agents[0];
  assert.deepEqual(agent.history, ["repeat", "repeat", "revised"]);
  assert.equal(agent.tokens.input, 4);
  adapter.poll();
  assert.deepEqual(store.getSnapshot().agents[0].history, agent.history);
});
