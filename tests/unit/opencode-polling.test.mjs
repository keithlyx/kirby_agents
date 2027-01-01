import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createOpenCodeAdapter } from "../../server/adapters/opencode.mjs";
import { createSessionStore } from "../../server/session-store.mjs";

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kirby-opencode-poll-"));
  const write = (relative, value) => {
    const file = path.join(dir, "storage", relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(value));
  };
  const session = (id, updated = 1) => write(`session/project/${id}.json`, {
    id, title: id, time: { created: 1, updated },
  });
  const message = (id, msg) => write(`message/${id}/${msg.id}.json`, msg);
  const part = (id, value) => write(`part/${id}/${value.id}.json`, value);
  const store = createSessionStore();
  const adapter = createOpenCodeAdapter({ store, dataDir: dir, indexTtlMs: 0 });
  t.after(() => {
    adapter.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return { dir, write, session, message, part, store, adapter };
}

test("OpenCode skips unchanged JSON, retries partial writes and observes in-place tool changes", (t) => {
  const f = fixture(t);
  f.session("root");
  f.message("root", { id: "m1", role: "assistant", tokens: { input: 12, output: 4 } });
  const tool = { id: "p1", type: "tool", tool: "edit", state: { status: "running", input: { path: "a.js" } } };
  f.part("m1", tool);
  f.adapter.poll();
  const first = f.adapter.getPollingStats();
  const agent = () => f.store.getSnapshot().agents.find((a) => a.threadId === "root");
  assert.equal(agent().tokens.total, 16);
  f.adapter.poll();
  const second = f.adapter.getPollingStats();
  assert.equal(second.jsonReads, first.jsonReads);
  assert.equal(second.appliedRecords, first.appliedRecords);

  const partFile = path.join(f.dir, "storage", "part", "m1", "p1.json");
  fs.writeFileSync(partFile, "{");
  f.adapter.poll();
  fs.writeFileSync(partFile, JSON.stringify({ ...tool, state: { ...tool.state, status: "error", error: "edit failed" } }));
  f.adapter.poll();
  assert.equal(agent().state, "failed");
  assert.equal(agent().tokens.total, 16);
  f.message("root", { id: "m2", role: "assistant", tokens: { input: 3, output: 2 } });
  f.part("m2", { id: "p2", type: "text", text: "new output" });
  f.adapter.poll();
  assert.equal(agent().tokens.total, 21);
  const end = f.adapter.getPollingStats();
  f.adapter.poll();
  assert.equal(f.adapter.getPollingStats().appliedRecords, end.appliedRecords);
});

test("OpenCode clears progress on root selection and does not replay on repeated polls", (t) => {
  const f = fixture(t);
  f.session("one", 2);
  f.session("two", 1);
  for (const id of ["one", "two"]) {
    f.message(id, { id: `m-${id}`, role: "assistant", tokens: { input: 10, output: 1 } });
  }
  f.adapter.poll();
  assert.equal(f.adapter.getCurrentSessionId(), "one");
  assert.equal(f.adapter.selectRootSession("two").ok, true);
  assert.equal(f.store.getSnapshot().agents[0].tokens.total, 11);
  assert.equal(f.adapter.getPollingStats().messages, 1);
  f.adapter.poll();
  assert.equal(f.store.getSnapshot().agents[0].tokens.total, 11);
  f.adapter.selectRootSession("one");
  assert.equal(f.store.getSnapshot().agents[0].tokens.total, 11);
  assert.equal(f.adapter.getPollingStats().messages, 1);
});

test("OpenCode long history retains progress beyond 1024 records without replay", (t) => {
  const f = fixture(t);
  f.session("root");
  for (let i = 0; i < 1050; i++) {
    f.message("root", { id: `m${i}`, role: "assistant", tokens: { input: 1, output: 1 }, time: { created: i + 1 } });
  }
  f.adapter.poll();
  const first = f.adapter.getPollingStats();
  assert.equal(first.records, 1050);
  assert.equal(f.store.getSnapshot().agents[0].tokens.total, 2100);
  f.message("root", { id: "m-next", role: "assistant", tokens: { input: 2, output: 1 }, time: { created: 2000 } });
  f.adapter.poll();
  const second = f.adapter.getPollingStats();
  assert.equal(second.appliedRecords - first.appliedRecords, 1);
  assert.equal(second.records, 1051);
  assert.equal(f.store.getSnapshot().agents[0].tokens.total, 2103);
  f.adapter.poll();
  assert.equal(f.adapter.getPollingStats().appliedRecords, second.appliedRecords);
});

test("OpenCode SQLite uses connection data_version and handles WAL updates", async (t) => {
  let DatabaseSync;
  try { ({ DatabaseSync } = await import("node:sqlite")); } catch { t.skip("node:sqlite unavailable"); return; }
  let db;
  t.after(() => db?.close());
  const f = fixture(t);
  db = new DatabaseSync(path.join(f.dir, "opencode.db"));
  db.exec(`
    PRAGMA journal_mode=WAL;
    CREATE TABLE session(id TEXT, parent_id TEXT, title TEXT, directory TEXT, time_created INTEGER, time_updated INTEGER);
    CREATE TABLE message(id TEXT, session_id TEXT, time_created INTEGER, data TEXT);
    CREATE TABLE part(id TEXT, message_id TEXT, data TEXT);
    INSERT INTO session VALUES('root', NULL, 'root', '', 1, 2);
  `);
  const insert = db.prepare("INSERT INTO message VALUES(?, 'root', ?, ?)");
  insert.run("m1", 1, JSON.stringify({ role: "assistant", tokens: { input: 5, output: 2 } }));
  const tool = { type: "tool", tool: "edit", state: { status: "running", input: { path: "a.js" } } };
  db.prepare("INSERT INTO part VALUES('p1', 'm1', ?)").run(JSON.stringify(tool));
  await f.adapter.start();
  const first = f.adapter.getPollingStats();
  const agent = () => f.store.getSnapshot().agents[0];
  assert.equal(agent().tokens.total, 7);
  f.adapter.poll();
  const second = f.adapter.getPollingStats();
  assert.equal(second.sqliteQueries - first.sqliteQueries, 1); // data_version only
  assert.equal(second.appliedRecords, first.appliedRecords);
  db.prepare("UPDATE part SET data = ? WHERE id = 'p1'").run(JSON.stringify({
    ...tool, state: { ...tool.state, status: "error", error: "failed" },
  }));
  f.adapter.poll();
  assert.equal(agent().state, "failed");
  assert.equal(agent().tokens.total, 7);
  insert.run("m2", 2, JSON.stringify({ role: "assistant", tokens: { input: 3, output: 1 } }));
  f.adapter.poll();
  assert.equal(agent().tokens.total, 11);
  const end = f.adapter.getPollingStats();
  f.adapter.poll();
  assert.equal(f.adapter.getPollingStats().appliedRecords, end.appliedRecords);
});
