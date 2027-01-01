import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createMultiHarnessAdapter, ALL_SESSIONS_ID } from "../../server/adapters/multi-harness.mjs";
import { createOpenCodeAdapter } from "../../server/adapters/opencode.mjs";
import { createSessionStore } from "../../server/session-store.mjs";
import { checkStoreSnapshotInvariants } from "../../server/lifecycle-spec.mjs";

async function fixture(t) {
  let DatabaseSync;
  try { ({ DatabaseSync } = await import("node:sqlite")); } catch { t.skip("node:sqlite unavailable"); return null; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kirby-oc-coordinator-"));
  const dataDir = path.join(dir, "opencode");
  fs.mkdirSync(dataDir);
  const db = new DatabaseSync(path.join(dataDir, "opencode.db"));
  db.exec(`
    PRAGMA journal_mode=WAL;
    CREATE TABLE session(id TEXT, parent_id TEXT, title TEXT, directory TEXT, time_created INTEGER, time_updated INTEGER);
    CREATE TABLE message(id TEXT, session_id TEXT, time_created INTEGER, data TEXT);
    CREATE TABLE part(id TEXT, message_id TEXT, data TEXT);
  `);
  const addSession = (id, updated, parent = null) => {
    db.prepare("INSERT INTO session VALUES(?, ?, ?, '', 1, ?)").run(id, parent, id, updated);
    db.prepare("INSERT INTO message VALUES(?, ?, 1, ?)").run(
      `msg-${id}`, id, JSON.stringify({ role: "assistant", tokens: { input: 3, output: 2 } }),
    );
  };
  const store = createSessionStore();
  const multi = createMultiHarnessAdapter({
    store, harness: "auto", sessionsDir: path.join(dir, "codex"), antigravityDir: path.join(dir, "anti"),
    opencodeDir: dataDir, claudeDir: path.join(dir, "claude"), geminiDir: path.join(dir, "gemini"),
  });
  t.after(() => {
    multi.stop();
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return { db, dataDir, store, multi, addSession };
}

test("coordinator discovers read-only SQLite roots and descendants without child timers", async (t) => {
  const f = await fixture(t);
  if (!f) return;
  f.addSession("root", 20);
  f.addSession("child", 21, "root");
  let timers = 0;
  t.mock.method(globalThis, "setInterval", () => { timers++; return { unref() {} }; });
  t.mock.method(globalThis, "clearInterval", () => {});
  f.multi.start();
  const agents = () => f.store.getSnapshot().agents;
  assert.deepEqual(agents().map((a) => a.threadId).sort(), ["child", "root"]);
  assert.equal(f.multi.getCurrentSessionId(), "root");
  assert.equal(timers, 1);
  assert.ok(agents().every((a) => a.tokens.total === 5));
  assert.equal(f.multi.selectRootSession(ALL_SESSIONS_ID).ok, true);
  assert.deepEqual(agents().map((a) => a.threadId).sort(), ["child", "root"]);
  assert.equal(timers, 1);
  f.db.prepare("INSERT INTO message VALUES('next', 'child', 2, ?)").run(
    JSON.stringify({ role: "assistant", tokens: { input: 4, output: 1 } }),
  );
  f.multi.poll();
  assert.equal(agents().find((a) => a.threadId === "child").tokens.total, 10);
  f.multi.poll();
  assert.equal(agents().find((a) => a.threadId === "child").tokens.total, 10);
  assert.deepEqual(checkStoreSnapshotInvariants(f.store.getSnapshot()), []);
});

test("OpenCode discovery uses its TTL and discards inactive descendant source caches", async (t) => {
  let adapter;
  t.after(() => adapter?.stop());
  const f = await fixture(t);
  if (!f) return;
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  f.addSession("root", 30);
  f.addSession("child", 31, "root");
  adapter = createOpenCodeAdapter({ store: createSessionStore(), dataDir: f.dataDir });
  adapter.poll();
  const initial = adapter.getPollingStats();
  assert.equal(initial.sqliteIndexBuilds, 1);
  assert.equal(initial.cachedSources, 2);
  for (let i = 0; i < 5; i++) {
    adapter.listRootSessions();
    adapter.poll();
  }
  assert.equal(adapter.getPollingStats().sqliteIndexBuilds, 1);
  f.db.prepare("UPDATE session SET parent_id = 'other' WHERE id = 'child'").run();
  now += 4001;
  adapter.poll();
  assert.equal(adapter.getPollingStats().sqliteIndexBuilds, 2);
  assert.equal(adapter.getPollingStats().cachedSources, 1);
});

test("All-Town evicts at twelve roots, restores re-entry, and releases ownership on reselect", async (t) => {
  const f = await fixture(t);
  if (!f) return;
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  for (let i = 0; i < 13; i++) f.addSession(`root-${i}`, now + i);
  assert.equal(f.multi.selectRootSession(ALL_SESSIONS_ID).ok, true);
  const agents = () => f.store.getSnapshot().agents;
  assert.equal(agents().length, 12);
  assert.ok(!agents().some((a) => a.threadId === "root-0"));
  f.db.prepare("UPDATE session SET time_updated = ? WHERE id = 'root-0'").run(now + 100);
  now += 4001;
  f.multi.poll();
  assert.equal(agents().length, 12);
  assert.ok(agents().some((a) => a.threadId === "root-0"));
  assert.ok(!agents().some((a) => a.threadId === "root-1"));
  assert.equal(agents().find((a) => a.threadId === "root-0").tokens.total, 5);
  assert.equal(f.multi.selectRootSession("root-1").ok, true);
  assert.deepEqual(agents().map((a) => a.threadId), ["root-1"]);
  assert.equal(f.multi.selectRootSession(ALL_SESSIONS_ID).ok, true);
  assert.equal(agents().length, 12);
  assert.ok(agents().every((a) => a.tokens.total === 5));
  assert.deepEqual(checkStoreSnapshotInvariants(f.store.getSnapshot()), []);
});
