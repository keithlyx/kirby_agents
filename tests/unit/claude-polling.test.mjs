import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createClaudeCodeAdapter } from "../../server/adapters/claude-code.mjs";
import { createSessionStore } from "../../server/session-store.mjs";

test("Claude caches discovery and unchanged headers while polling the selected transcript", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kirby-claude-poll-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const project = path.join(dir, "project");
  fs.mkdirSync(project);
  const writeSession = (id) => {
    const file = path.join(project, `${id}.jsonl`);
    fs.writeFileSync(file, JSON.stringify({ type: "user", sessionId: id, message: { content: `Task ${id}` } }) + "\n");
    return file;
  };
  const selected = writeSession("selected");
  const removed = writeSession("removed");
  let now = 100;
  const store = createSessionStore();
  const adapter = createClaudeCodeAdapter({ store, projectsDir: dir, now: () => now });
  let headerReads = 0;
  const readSync = fs.readSync;
  fs.readSync = /** @type {any} */ (function (fd, buffer, offset, length, position) {
    if (length === 65536 && position === 0) headerReads++;
    return readSync.apply(this, arguments);
  });
  t.after(() => { fs.readSync = readSync; });

  assert.equal(adapter.listRootSessions().length, 2);
  assert.equal(headerReads, 2);
  assert.equal(adapter.selectRootSession("selected").ok, true);
  now = 5099;
  adapter.listRootSessions();
  assert.equal(headerReads, 2, "repeated listing must not reread headers");
  fs.appendFileSync(selected, JSON.stringify({ type: "assistant", sessionId: "selected", message: { usage: { input_tokens: 17, output_tokens: 3 } } }) + "\n");
  adapter.poll();
  assert.equal(store.getSnapshot().agents[0].tokens.input, 17, "selected appends are processed before discovery expires");
  assert.equal(headerReads, 2);

  fs.unlinkSync(removed);
  writeSession("new");
  now = 5100;
  const refreshed = adapter.listRootSessions();
  assert.deepEqual(refreshed.map((s) => s.id).sort(), ["new", "selected"]);
  assert.equal(headerReads, 4, "changed and new files are probed on refresh");
  now = 10100;
  adapter.listRootSessions();
  assert.equal(headerReads, 4, "unchanged headers remain cached across refreshes");
});

test("explicit Claude selection can discover a newly created session within the TTL", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kirby-claude-select-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const adapter = createClaudeCodeAdapter({ store: createSessionStore(), projectsDir: dir, now: () => 1 });
  assert.deepEqual(adapter.listRootSessions(), []);
  const project = path.join(dir, "project");
  fs.mkdirSync(project);
  fs.writeFileSync(path.join(project, "new.jsonl"), JSON.stringify({ type: "user", sessionId: "new" }) + "\n");
  assert.equal(adapter.selectRootSession("new").ok, true);
});
