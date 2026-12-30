import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createSessionStore } from "../../server/session-store.mjs";
import {
  createCodexJsonlAdapter,
  readSessionMeta,
  readableTask,
  shortAgentId,
} from "../../server/adapters/codex-jsonl.mjs";
import { createDemoSwarmAdapter } from "../../server/adapters/demo-swarm.mjs";
import { createReplayAdapter } from "../../server/adapters/replay.mjs";
import { startServer } from "../../server/server.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.resolve(__dirname, "..", "fixtures", "codex-sessions");

test("readSessionMeta parses 256KB header lines and enforces rec.type === session_meta", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kirby-agents-meta-test-"));
  try {
    // 180KB base_instructions header (> 64KB, < 256KB)
    const bigHeaderFile = path.join(tmpDir, "rollout-2026-12-28T12-00-00-99999999-9999-4999-8999-999999999999.jsonl");
    const padding = "x".repeat(180_000);
    const metaLine = JSON.stringify({
      timestamp: "2026-12-28T12:00:00.000Z",
      type: "session_meta",
      payload: {
        id: "99999999-9999-4999-8999-999999999999",
        session_id: "99999999-9999-4999-8999-999999999999",
        cwd: "/workspace/huge-header",
        base_instructions: padding,
      },
    });
    fs.writeFileSync(bigHeaderFile, metaLine + "\n");

    const parsed = readSessionMeta(bigHeaderFile);
    assert.ok(parsed);
    assert.equal(parsed.id, "99999999-9999-4999-8999-999999999999");
    assert.equal(parsed.cwd, "/workspace/huge-header");

    // Non-session_meta first line must be ignored
    const wrongTypeFile = path.join(tmpDir, "rollout-2026-12-28T12-00-01-88888888-8888-4888-8888-888888888888.jsonl");
    fs.writeFileSync(wrongTypeFile, JSON.stringify({
      timestamp: "2026-12-28T12:00:01.000Z",
      type: "event_msg",
      payload: { id: "should-ignore", session_id: "should-ignore" },
    }) + "\n");
    assert.equal(readSessionMeta(wrongTypeFile), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("readableTask filters encrypted gAAAA... tokens and shortAgentId uses tail-8 UUID", () => {
  assert.equal(
    readableTask("gAAAAABnEncryptedPayloadToken0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_-abcdef"),
    ""
  );
  assert.equal(readableTask("  Inspect sprites\r\n"), "Inspect sprites");
  assert.equal(shortAgentId("22222222-2222-4222-8222-aaaa11112222"), "ag-11112222");
});

test("codex-jsonl parses subagent id vs parent session_id, bornAt filter, encrypted hints, and multi-session switching", () => {
  // Copy fixtures into temp dir with explicit deterministic mtimes so Root 2 is newest
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kirby-agents-codex-test-"));
  try {
    const destDay = path.join(tmpDir, "2026", "12", "28");
    fs.mkdirSync(destDay, { recursive: true });
    const srcDay = path.join(FIXTURES_DIR, "2026", "12", "28");
    for (const file of fs.readdirSync(srcDay)) {
      const target = path.join(destDay, file);
      fs.copyFileSync(path.join(srcDay, file), target);
      const isRoot2 = file.includes("44444444") || file.includes("55555555");
      const mtime = new Date(isRoot2 ? "2026-12-28T11:05:00Z" : "2026-12-28T10:05:00Z");
      fs.utimesSync(target, mtime, mtime);
    }

    const store = createSessionStore({ outputThrottleMs: 0 });
    const adapter = createCodexJsonlAdapter({ store, sessionsDir: tmpDir });

    // Initial poll auto-selects newest root session (Root 2: kirby-beta)
    adapter.poll();
    assert.equal(adapter.getCurrentSessionId(), "44444444-4444-4444-8444-444444444444");

    const roots = adapter.listRootSessions();
    assert.equal(roots.length, 2);
    assert.equal(roots[0].id, "44444444-4444-4444-8444-444444444444");
    assert.equal(roots[0].active, true);
    assert.equal(roots[1].id, "11111111-1111-4111-8111-111111111111");
    assert.equal(roots[1].active, false);

    // Beta subagent was discovered and tailed
    const betaAgent = store.getAgent("ag-55556666");
    assert.ok(betaAgent);
    assert.equal(betaAgent.name, "builder");
    assert.equal(betaAgent.task, "Assemble release bundle for beta");
    assert.deepEqual(betaAgent.history, ["Packaging beta build artifacts..."]);

    // Switch to Root 1 (kirby-alpha)
    const switchRes = adapter.selectRootSession("11111111-1111-4111-8111-111111111111");
    assert.equal(switchRes.ok, true);
    assert.equal(adapter.getCurrentSessionId(), "11111111-1111-4111-8111-111111111111");

    // Subsequent poll stays pinned on Root 1 instead of reverting to newest
    adapter.poll();
    assert.equal(adapter.getCurrentSessionId(), "11111111-1111-4111-8111-111111111111");

    // Verify subagent 1 (scout):
    // - Short ID tail-8 from own id (not parent session_id)
    // - Plaintext spawn hint applied
    // - Pre-birth forked parent context filtered out
    // - Message within -2000ms tolerance kept
    // - Cross-channel twin + task_complete echo deduped
    const scout = store.getAgent("ag-11112222");
    assert.ok(scout);
    assert.equal(scout.name, "scout");
    assert.equal(scout.task, "Inspect the cast allocator and verify 30 slots");
    assert.equal(scout.state, "completed");
    assert.deepEqual(scout.history, [
      "Within -2000ms birth tolerance: starting audit",
      "Verified all 30 primary cast permutations.",
    ]);

    // Verify subagent 2 (security-bot):
    // - Encrypted gAAAA... spawn message fell back to task_name
    // - turn_aborted marked failed and late task_complete did NOT revive it
    const secBot = store.getAgent("ag-33334444");
    assert.ok(secBot);
    assert.equal(secBot.name, "security-bot");
    assert.equal(secBot.task, "Audit sprite pack security");
    assert.equal(secBot.state, "failed");

    // Selecting unknown session fails cleanly
    assert.equal(adapter.selectRootSession("nonexistent-id").ok, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("replay adapter replays root + subagents cleanly with pause/resume/speed controls", async () => {
  const rootFile = path.join(
    FIXTURES_DIR, "2026", "12", "28",
    "rollout-2026-12-28T10-00-00-11111111-1111-4111-8111-111111111111.jsonl"
  );
  const store = createSessionStore({ outputThrottleMs: 0 });
  const replay = createReplayAdapter({
    store,
    file: rootFile,
    speed: 500,
    sessionsDir: FIXTURES_DIR,
  });

  replay.setSpeed(500);
  await replay.start();

  const status = replay.getStatus();
  assert.equal(status.finished, true);
  assert.equal(status.active, false);
  assert.ok(status.totalEvents > 0);
  assert.equal(status.dropped, 0);

  const scout = store.getAgent("ag-11112222");
  assert.ok(scout);
  assert.equal(scout.state, "completed");
  assert.ok(!scout.history.some(h => h.includes("FORKED PARENT CONTEXT")));

  const secBot = store.getAgent("ag-33334444");
  assert.ok(secBot);
  assert.equal(secBot.state, "failed");
});

test("demo-swarm adapter seeds mixed states and scales cleanly from 1 to 35 agents", () => {
  for (const count of [1, 8, 16, 35]) {
    const store = createSessionStore({ outputThrottleMs: 0 });
    const demo = createDemoSwarmAdapter({ store, agents: count, tickMs: 60000 });
    demo.start();

    const snap = store.getSnapshot();
    assert.equal(snap.agents.length, count);
    assert.equal(snap.demo, true);
    assert.match(snap.sessionLabel, /^Waddle Dee Town Demo/);

    const states = new Set(snap.agents.map(a => a.state));
    assert.ok(states.has("working"));
    if (count >= 4) assert.ok(states.has("completed"));
    if (count >= 6) assert.ok(states.has("failed"));
    if (count >= 8) assert.ok(states.has("stalled"));
    if (count >= 35) {
      assert.equal(snap.agents[0].character.displayName, "Bandana Waddle Dee");
      assert.equal(snap.agents[24].character.displayName, "Keeby (Yellow Kirby)");
      assert.equal(snap.agents[29].character.displayName, "Shadow Kirby");
      assert.equal(snap.agents[30].character.badge, "#31");
      assert.equal(snap.agents[30].character.id, "kirby-snow");
      assert.equal(snap.agents[30].character.displayName, "Snow Kirby");
    }

    demo.step();
    demo.stop();
  }
});

test("HTTP server exposes REST endpoints, security headers, and session switching", async () => {
  const instance = await startServer({
    port: 0,
    host: "127.0.0.1",
    sessionsDir: FIXTURES_DIR,
    noSidebar: true,
    quiet: true,
  });

  try {
    const stateRes = await fetch(`${instance.url}/api/state`);
    assert.equal(stateRes.status, 200);
    assert.match(stateRes.headers.get("content-security-policy") || "", /default-src 'self'/);
    const stateJson = await stateRes.json();
    assert.equal(stateJson.coordinator.id, "kirby");
    assert.equal(stateJson.coordinator.displayName, "Kirby");

    const castRes = await fetch(`${instance.url}/api/cast`);
    assert.equal(castRes.status, 200);
    const castJson = await castRes.json();
    assert.equal(castJson.totalPrimary, 30);
    assert.equal(castJson.totalOverflow, 8);
    assert.equal(castJson.coordinator.displayName, "Kirby");
    assert.equal(castJson.primary[0].displayName, "Bandana Waddle Dee");

    const sessionsRes = await fetch(`${instance.url}/api/sessions`);
    assert.equal(sessionsRes.status, 200);
    const sessionsJson = await sessionsRes.json();
    assert.equal(sessionsJson.sessions[0].id, "__all__");
    assert.equal(sessionsJson.sessions.filter((s) => s.id !== "__all__").length, 2);

    const selectRes = await fetch(`${instance.url}/api/sessions/select`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: "11111111-1111-4111-8111-111111111111" }),
    });
    assert.equal(selectRes.status, 200);
    const selectJson = await selectRes.json();
    assert.equal(selectJson.ok, true);
    assert.equal(selectJson.currentSessionId, "11111111-1111-4111-8111-111111111111");
    assert.equal(selectJson.snapshot.agents.length, 2);
  } finally {
    await instance.close();
  }
});

test("HTTP server streams SSE snapshot, serves validated pack PNGs, and handles /api/replay", async () => {
  const tmpPack = fs.mkdtempSync(path.join(os.tmpdir(), "kirby-agents-srv-pack-"));
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const spriteDir = path.join(tmpPack, "cast", "bandana-waddle-dee");
  fs.mkdirSync(spriteDir, { recursive: true });
  fs.writeFileSync(path.join(spriteDir, "portrait.png"), pngBytes);
  fs.writeFileSync(path.join(tmpPack, "pack.json"), JSON.stringify({
    name: "Server Test Pack",
    overrides: {
      "bandana-waddle-dee": {
        displayName: "Pack Bandana Dee",
        portrait: "cast/bandana-waddle-dee/portrait.png",
      },
    },
  }));

  const rootFile = path.join(
    FIXTURES_DIR, "2026", "12", "28",
    "rollout-2026-12-28T10-00-00-11111111-1111-4111-8111-111111111111.jsonl"
  );

  const instance = await startServer({
    port: 0,
    host: "127.0.0.1",
    replay: rootFile,
    speed: 2,
    sessionsDir: FIXTURES_DIR,
    packDir: tmpPack,
    noSidebar: true,
    quiet: true,
  });

  try {
    // Valid pack PNG is served
    const assetRes = await fetch(`${instance.url}/api/pack-asset/cast/bandana-waddle-dee/portrait.png`);
    assert.equal(assetRes.status, 200);
    assert.equal(assetRes.headers.get("content-type"), "image/png");
    const assetBuf = Buffer.from(await assetRes.arrayBuffer());
    assert.deepEqual(assetBuf, pngBytes);

    // Traversal attempt is rejected
    const badAsset = await fetch(`${instance.url}/api/pack-asset/%2e%2e/pack.json`);
    assert.equal(badAsset.status, 404);

    // Replay controls respond cleanly
    const pauseRes = await fetch(`${instance.url}/api/replay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "pause" }),
    });
    assert.equal(pauseRes.status, 200);
    assert.equal((await pauseRes.json()).status.paused, true);

    const speedRes = await fetch(`${instance.url}/api/replay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "speed", speed: 100 }),
    });
    assert.equal(speedRes.status, 200);
    assert.equal((await speedRes.json()).status.speed, 100);

    const resumeRes = await fetch(`${instance.url}/api/replay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "resume" }),
    });
    assert.equal(resumeRes.status, 200);
    assert.equal((await resumeRes.json()).status.paused, false);

    // SSE /events delivers immediate snapshot
    const ctrl = new AbortController();
    const sseRes = await fetch(`${instance.url}/events`, { signal: ctrl.signal });
    assert.equal(sseRes.status, 200);
    assert.match(sseRes.headers.get("content-type") || "", /text\/event-stream/);
    const reader = sseRes.body.getReader();
    const { value } = await reader.read();
    const firstChunk = new TextDecoder().decode(value);
    assert.match(firstChunk, /^data: /);
    const payload = JSON.parse(firstChunk.split("\n")[0].slice(6));
    assert.equal(payload.type, "snapshot");
    assert.equal(payload.coordinator.id, "kirby");
    assert.equal(payload.coordinator.displayName, "Kirby");
    ctrl.abort();
  } finally {
    await instance.close();
    fs.rmSync(tmpPack, { recursive: true, force: true });
  }
});
