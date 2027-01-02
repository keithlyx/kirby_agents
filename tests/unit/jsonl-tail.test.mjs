import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readJsonlTail, drainJsonlTail } from "../../server/adapters/jsonl-tail.mjs";

function fixture(t, content = /** @type {string | Uint8Array} */ ("")) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kirby-jsonl-tail-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "events.jsonl");
  fs.writeFileSync(file, content);
  return file;
}

test("preserves split UTF-8 and partial lines across polls and bounded reads", (t) => {
  const record = Buffer.from('{"text":"星🌟"}\n');
  const split = record.indexOf(Buffer.from("🌟")) + 2;
  const file = fixture(t, record.subarray(0, split));
  const cursor = {};
  assert.deepEqual(drainJsonlTail(file, cursor, { maxBytes: 2 }), []);
  fs.appendFileSync(file, record.subarray(split));
  assert.deepEqual(drainJsonlTail(file, cursor, { maxBytes: 2 }).map((l) => JSON.parse(l)), [{ text: "星🌟" }]);
  assert.deepEqual(drainJsonlTail(file, cursor), []);
});

test("accounts for actual short reads and bounds each allocation/read", (t) => {
  const file = fixture(t, '{"a":1}\n{"a":2}\n');
  const sizes = [];
  const fsImpl = Object.create(fs);
  fsImpl.readSync = (fd, buffer, offset, length, position) => {
    sizes.push(length);
    return fs.readSync(fd, buffer, offset, Math.min(length, 3), position);
  };
  const cursor = {};
  const first = readJsonlTail(file, cursor, { maxBytes: 5, fsImpl });
  assert.equal(first.bytesRead, 3);
  assert.equal(cursor.offset, 3);
  const lines = drainJsonlTail(file, cursor, { maxBytes: 5, fsImpl });
  assert.deepEqual(lines.map((l) => JSON.parse(l)), [{ a: 1 }, { a: 2 }]);
  assert.ok(sizes.every((size) => size <= 5));
});

test("detects truncation and replacement, discarding pending bytes", (t) => {
  const file = fixture(t, '{"incomplete":');
  const cursor = {};
  assert.deepEqual(drainJsonlTail(file, cursor), []);
  fs.writeFileSync(file, '{"x":1}\n');
  const truncated = readJsonlTail(file, cursor);
  assert.equal(truncated.reset, true);
  assert.deepEqual(truncated.lines.map((l) => JSON.parse(l)), [{ x: 1 }]);
  fs.renameSync(file, `${file}.old`);
  fs.writeFileSync(file, '{"x":22222}\n');
  const replaced = readJsonlTail(file, cursor);
  assert.equal(replaced.reset, true);
  assert.deepEqual(replaced.lines.map((l) => JSON.parse(l)), [{ x: 22222 }]);
});

test("consumes a valid final record once and skips its later newline", (t) => {
  const file = fixture(t, '{"x":1}');
  const cursor = {};
  assert.deepEqual(drainJsonlTail(file, cursor).map((l) => JSON.parse(l)), [{ x: 1 }]);
  fs.appendFileSync(file, '\r');
  assert.deepEqual(drainJsonlTail(file, cursor), []);
  fs.appendFileSync(file, '\n{"x":2}\n');
  assert.deepEqual(drainJsonlTail(file, cursor, { maxBytes: 1 }).map((l) => JSON.parse(l)), [{ x: 2 }]);
});

test("newline-only mode waits for a terminating newline", (t) => {
  const file = fixture(t, '{"x":1}');
  const cursor = {};
  assert.deepEqual(drainJsonlTail(file, cursor, { consumeFinal: false }), []);
  fs.appendFileSync(file, '\n');
  assert.deepEqual(drainJsonlTail(file, cursor, { consumeFinal: false }).map((l) => JSON.parse(l)), [{ x: 1 }]);
});
