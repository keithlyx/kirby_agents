import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startServer } from "../../server/server.mjs";

const id = "11111111-1111-4111-8111-111111111111";
const marker = "SYNTHETIC_PRIVATE_MARKER";
const link = `https://example.test/${marker}`;

async function fixture(t, redact, { includeUnnamed = false, replay = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kirby-redaction-"));
  const sessionsDir = path.join(dir, marker);
  fs.mkdirSync(sessionsDir);
  const file = path.join(sessionsDir, `rollout-${marker}-${id}.jsonl`);
  fs.writeFileSync(file, JSON.stringify({ type: "session_meta", payload: {
    id, session_id: id, cwd: `/workspace/${marker}`, cli_version: marker,
  } }) + "\n");
  const unnamed = path.join(sessionsDir, `rollout-unnamed-${marker}.jsonl`);
  if (includeUnnamed) fs.writeFileSync(unnamed, JSON.stringify({ type: "session_meta", payload: { cwd: sessionsDir } }) + "\n");
  if (replay) fs.writeFileSync(unnamed, JSON.stringify({ type: "event_msg", timestamp: "2026-12-31T00:00:00Z", payload: { type: "task_complete" } }) + "\n");
  const options = { port: 0, noSidebar: true, quiet: true, harness: "codex", sessionsDir, redact };
  const srv = await startServer({ ...options, ...(replay ? { replay: unnamed } : {}) });
  t.after(async () => {
    await srv.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return srv;
}

test("missing native IDs never turn redacted fixture filenames into public session IDs", async (t) => {
  const srv = await fixture(t, true, { includeUnnamed: true });
  const sessions = await json(`${srv.url}/api/sessions`);
  noPrivate(sessions);
  const unnamed = sessions.sessions.find((session) => session.id !== id && session.id !== "__all__");
  assert.ok(unnamed?.id);
  const selected = await json(`${srv.url}/api/sessions/select`, { sessionId: unnamed.id });
  assert.equal(selected.currentSessionId, unnamed.id);
  noPrivate(selected);

  const replay = await fixture(t, true, { replay: true });
  const replaySessions = await json(`${replay.url}/api/sessions`);
  assert.match(replaySessions.currentSessionId, /^replay-/);
  noPrivate(replaySessions);
  noPrivate(await json(`${replay.url}/api/replay`, { action: "pause" }));
});

async function json(url, body) {
  const res = await fetch(url, body === undefined ? undefined : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  assert.equal(res.status, 200);
  return res.json();
}

function noPrivate(value) {
  assert.equal(JSON.stringify(value).includes(marker), false, JSON.stringify(value));
}

test("redacted HTTP, SSE and MCP expose only public session and worker fields", async (t) => {
  const srv = await fixture(t, true);
  const sessions = await json(`${srv.url}/api/sessions`);
  noPrivate(sessions);
  assert.equal(sessions.sessions.find((s) => s.id === id)?.id, id);
  const selected = await json(`${srv.url}/api/sessions/select`, { sessionId: id });
  assert.equal(selected.currentSessionId, id);
  noPrivate(selected);

  srv.store.spawnAgent({ id: "worker", name: marker, project: marker, task: marker,
    text: marker, threadId: "worker-thread", sessionPath: `/private/${marker}`,
    resumeCommand: marker, lastTool: `shell ${marker}`, sourceApp: marker,
    filesTouched: [`/private/${marker}.ts`], links: [{ url: link, label: marker }] });
  srv.store.spawnAgent({ id: "worker-2", name: `${marker}_TWO`, project: marker, threadId: "worker-2" });
  const edit = await json(`${srv.url}/api/events`, {
    hook_event_name: "PreToolUse", harness: "codex", agent_id: "worker-2",
    cwd: "/private", tool_name: "Write", tool_input: { file_path: `${marker}.ts` },
  });
  noPrivate(edit);
  const lock = await json(`${srv.url}/api/collisions/check`, { filePath: `/private/${marker}.ts` });
  assert.equal(lock.locked, true);
  noPrivate(lock);
  const hook = await json(`${srv.url}/api/events`, {
    hook_event_name: "PreToolUse", harness: "codex", agent_id: "hook-worker",
    tool_name: "Write", tool_input: { file_path: `/private/${marker}.ts` },
  });
  noPrivate(hook);
  assert.ok(hook.conflicts.length > 0);
  const controller = new AbortController();
  try {
    const response = await fetch(`${srv.url}/events`, { signal: controller.signal });
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let pending = "";
    async function nextFrame() {
      while (!pending.includes("\n\n")) {
        const { value, done } = await reader.read();
        assert.equal(done, false);
        pending += decoder.decode(value, { stream: true });
      }
      const end = pending.indexOf("\n\n");
      const frame = pending.slice(0, end);
      pending = pending.slice(end + 2);
      return JSON.parse(frame.slice("data: ".length));
    }
    const snap = await nextFrame();
    assert.equal(snap.type, "snapshot");
    noPrivate(snap);
    srv.store.setSessionMeta({ sessionLabel: marker, replay: { file: `/private/${marker}`, active: true } });
    srv.store.updateAgentTelemetry("worker", { project: `${marker}_PROJECT`, lastTool: `shell ${marker}` }, { forceBroadcast: true });
    srv.store.completeAgent("worker", `${marker} ${link}`);
    const frames = [];
    while (!frames.some((f) => f.type === "deliverable")) frames.push(await nextFrame());
    noPrivate(frames);
    assert.ok(frames.some((f) => f.type === "session"));
    assert.ok(frames.some((f) => f.type === "telemetry"));
    noPrivate(await json(`${srv.url}/api/state`));
    noPrivate(await json(`${srv.url}/api/deliverables`));
    const state = await json(`${srv.url}/api/state`);
    assert.ok(state.collisions.length > 0);
    assert.equal(state.deliverables[0].agentName, "[redacted]");

    const oldPort = process.env.KIRBY_AGENTS_PORT;
    process.env.KIRBY_AGENTS_PORT = String(srv.port);
    try {
      const { callTool } = await import(/** @type {any} */ ("../../server/mcp.mjs?redaction-test"));
      for (const tool of ["kirby_agents_status", "kirby_open_plaza"]) {
        const result = await callTool(tool);
        assert.equal(result.structuredContent.running, true);
        noPrivate(result);
      }
    } finally {
      if (oldPort === undefined) delete process.env.KIRBY_AGENTS_PORT;
      else process.env.KIRBY_AGENTS_PORT = oldPort;
    }
    srv.store.resetSession({ sessionId: id, sessionLabel: marker, replay: { file: `/private/${marker}` } });
    const resetFrames = [];
    while (!resetFrames.some((f) => f.type === "reset")) resetFrames.push(await nextFrame());
    noPrivate(resetFrames);
  } finally {
    controller.abort();
  }
});

test("unredacted sessions preserve labels and paths and remain selectable", async (t) => {
  const srv = await fixture(t, false);
  const sessions = await json(`${srv.url}/api/sessions`);
  const entry = sessions.sessions.find((s) => s.id === id);
  assert.ok(entry.label.includes(marker));
  assert.ok(entry.file.includes(marker));
  const selected = await json(`${srv.url}/api/sessions/select`, { sessionId: entry.id });
  assert.ok(selected.label.includes(marker));
  assert.ok((await json(`${srv.url}/api/state`)).sessionLabel.includes(marker));
});
