import fs from "node:fs";

// The caller owns one cursor per file. Pending bytes stay undecoded until a
// complete record is available, including when a UTF-8 character spans reads.
export function readJsonlTail(file, cursor, { maxBytes = 256 * 1024, consumeFinal = true, fsImpl = fs } = {}) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new RangeError("maxBytes must be positive");
  const observed = fsImpl.statSync(file);
  if (cursor.identity === `${observed.dev}:${observed.ino}` && (cursor.offset || 0) === observed.size) {
    return { lines: [], bytesRead: 0, reset: false, more: false };
  }
  const fd = fsImpl.openSync(file, "r");
  try {
    const stat = fsImpl.fstatSync(fd);
    const identity = `${stat.dev}:${stat.ino}`;
    const reset = cursor.identity !== undefined && (cursor.identity !== identity || stat.size < (cursor.offset || 0));
    if (reset) {
      cursor.offset = 0;
      cursor.pending = Buffer.alloc(0);
      cursor.skipNewline = false;
    }
    cursor.identity = identity;
    const offset = cursor.offset || 0;
    const length = Math.min(maxBytes, Math.max(0, stat.size - offset));
    if (!length) return { lines: [], bytesRead: 0, reset, more: false };
    const buffer = Buffer.allocUnsafe(length);
    const bytesRead = fsImpl.readSync(fd, buffer, 0, length, offset);
    if (!bytesRead) return { lines: [], bytesRead: 0, reset, more: false };
    cursor.offset = offset + bytesRead;
    let chunk = buffer.subarray(0, bytesRead);
    if (cursor.skipNewline) {
      if (cursor.skipNewline === "cr") {
        if (chunk[0] === 10) chunk = chunk.subarray(1);
      } else if (chunk[0] === 13 && chunk.length === 1) {
        cursor.skipNewline = "cr";
        return { lines: [], bytesRead, reset, more: cursor.offset < stat.size };
      } else if (chunk[0] === 13 && chunk[1] === 10) chunk = chunk.subarray(2);
      else if (chunk[0] === 10) chunk = chunk.subarray(1);
      cursor.skipNewline = false;
    }
    const data = cursor.pending?.length ? Buffer.concat([cursor.pending, chunk]) : chunk;
    const lines = [];
    let start = 0;
    for (let end = data.indexOf(10); end !== -1; end = data.indexOf(10, start)) {
      const line = data.subarray(start, end).toString("utf8").trim();
      if (line) lines.push(line);
      start = end + 1;
    }
    cursor.pending = Buffer.from(data.subarray(start));
    const more = cursor.offset < stat.size;
    if (consumeFinal && !more && cursor.pending.length) {
      const line = cursor.pending.toString("utf8").trim();
      try {
        JSON.parse(line);
        lines.push(line);
        cursor.pending = Buffer.alloc(0);
        cursor.skipNewline = true;
      } catch { /* a partial record remains in the cursor */ }
    }
    return { lines, bytesRead, reset, more };
  } finally {
    fsImpl.closeSync(fd);
  }
}

// Drain the current revision for adapters that historically consumed the
// entire available transcript in one poll. Each individual read is bounded.
export function drainJsonlTail(file, cursor, options) {
  const lines = [];
  let result;
  do {
    try {
      result = readJsonlTail(file, cursor, options);
    } catch (error) {
      if (lines.length) return lines;
      throw error;
    }
    for (const line of result.lines) lines.push(line);
  } while (result.more && result.bytesRead > 0);
  return lines;
}
