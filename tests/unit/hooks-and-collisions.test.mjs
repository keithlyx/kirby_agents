import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import { extractFilePathsFromToolInput, redactPath, redactText } from "../../server/lifecycle-spec.mjs";
import { createSessionStore } from "../../server/session-store.mjs";
import { createWebhookNotifier } from "../../server/notifier.mjs";
import { startServer } from "../../server/server.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const HOOK_SCRIPT = path.join(REPO_ROOT, "hooks", "kirby-hook.mjs");
const CODEX_FIXTURES = path.join(REPO_ROOT, "tests", "fixtures", "codex-sessions");

function postJson(url, body) {
  return new Promise((resolve, reject) => {
    const data = Buffer.from(JSON.stringify(body), "utf8");
    const u = new URL(url);
    const req = http.request(
      {
        hostname: u.hostname,
        port: u.port,
        path: u.pathname,
        method: "POST",
        headers: { "Content-Type": "application/json", "Content-Length": data.length },
      },
      (res) => {
        let out = "";
        res.setEncoding("utf8");
        res.on("data", (c) => { out += c; });
        res.on("end", () => resolve({ status: res.statusCode, body: JSON.parse(out) }));
      }
    );
    req.on("error", reject);
    req.write(data);
    req.end();
  });
}

function runHookSubprocess(args, inputObj) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [HOOK_SCRIPT, ...args], {
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (d) => { stdout += d; });
    child.stderr.on("data", (d) => { stderr += d; });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout: stdout.trim(), stderr: stderr.trim() }));
    if (inputObj !== undefined) {
      child.stdin.write(JSON.stringify(inputObj));
    }
    child.stdin.end();
  });
}

test("extractFilePathsFromToolInput parses single fields, arrays, and Codex apply_patch diffs", () => {
  assert.deepEqual(
    extractFilePathsFromToolInput("Edit", { file_path: "/repo/src/auth/login.ts" }),
    ["src/auth/login.ts"]
  );
  assert.deepEqual(
    extractFilePathsFromToolInput("replace_file_content", { TargetFile: "/a/b/c/d/index.js" }),
    ["c/d/index.js"]
  );
  assert.deepEqual(
    extractFilePathsFromToolInput("apply_patch", {
      command: [
        "*** Begin Patch",
        "*** Update File: server/session-store.mjs",
        "@@",
        "*** Add File: server/new-file.mjs",
        "*** Delete File: old/unused.mjs",
        "*** Move to: server/moved.mjs",
        "*** End Patch",
      ].join("\n"),
    }),
    ["server/session-store.mjs", "server/new-file.mjs", "old/unused.mjs", "server/moved.mjs"]
  );
});

test("POST /api/events handles full lifecycle, PermissionRequest, and collision warn/block via hook relay", async (t) => {
  const sessionsDir = fs.mkdtempSync(path.join(os.tmpdir(), "kirby-hook-fixture-"));
  t.after(() => fs.rmdirSync(sessionsDir));
  const srv = await startServer({ port: 0, noSidebar: true, quiet: true, collisionMode: "warn", harness: "codex", sessionsDir });
  try {
    const startRes = await postJson(`${srv.url}/api/events`, {
      hook_event_name: "SessionStart",
      harness: "codex",
      session_id: "sess-a",
      cwd: "/work/kirby_agents",
    });
    assert.equal(startRes.status, 200);
    assert.equal(startRes.body.ok, true);

    await postJson(`${srv.url}/api/events`, {
      hook_event_name: "PreToolUse",
      harness: "codex",
      session_id: "sess-a",
      cwd: "/work/kirby_agents",
      tool_name: "apply_patch",
      tool_input: { command: "*** Update File: server/session-store.mjs" },
    });

    const lockRes = await postJson(`${srv.url}/api/collisions/check`, {
      filePath: "/work/kirby_agents/server/session-store.mjs",
      agentId: "sess-b",
    });
    assert.equal(lockRes.body.locked, true);
    assert.equal(lockRes.body.conflicts.length, 1);
    assert.equal(lockRes.body.conflicts[0].id, "sess-a");
    assert.equal(lockRes.body.conflicts[0].editing, true);

    // Hook subprocess in warn mode emits additionalContext
    const warnOut = await runHookSubprocess(["--port", String(srv.port), "--harness", "claude-code", "--guard", "warn"], {
      hook_event_name: "PreToolUse",
      session_id: "sess-b",
      tool_name: "Edit",
      tool_input: { file_path: "/work/kirby_agents/server/session-store.mjs" },
    });
    assert.equal(warnOut.code, 0);
    const warnJson = JSON.parse(warnOut.stdout);
    assert.equal(warnJson.hookSpecificOutput.hookEventName, "PreToolUse");
    assert.match(warnJson.hookSpecificOutput.additionalContext, /session-store\.mjs/);

    // Hook subprocess in block mode emits permissionDecision: "deny"
    const blockOut = await runHookSubprocess(["--port", String(srv.port), "--harness", "antigravity", "--guard", "block"], {
      hook_event_name: "PreToolUse",
      session_id: "sess-c",
      tool_name: "replace_file_content",
      tool_input: { TargetFile: "/work/kirby_agents/server/session-store.mjs" },
    });
    assert.equal(blockOut.code, 0);
    const blockJson = JSON.parse(blockOut.stdout);
    assert.equal(blockJson.hookSpecificOutput.permissionDecision, "deny");

    // PermissionRequest sets needsApproval = true
    await postJson(`${srv.url}/api/events`, {
      hook_event_name: "PermissionRequest",
      harness: "codex",
      session_id: "sess-a",
      tool_name: "Bash",
      tool_input: { description: "Run git push" },
    });
    const aAfter = srv.store.getSnapshot().agents.find((a) => a.id === "sess-a");
    assert.equal(aAfter.needsApproval, true);
    assert.equal(aAfter.activity, "waiting");
    assert.equal(aAfter.approvalPrompt, "Run git push");

    // Stop clears needsApproval & editingFiles and records deliverable
    await postJson(`${srv.url}/api/events`, {
      hook_event_name: "Stop",
      harness: "codex",
      session_id: "sess-a",
      summary: "All tests pass",
    });
    const aDone = srv.store.getSnapshot().agents.find((a) => a.id === "sess-a");
    assert.equal(aDone.state, "completed");
    assert.equal(aDone.needsApproval, false);
    assert.deepEqual(aDone.editingFiles, []);
    assert.equal(srv.store.getDeliverables().length, 1);
  } finally {
    await srv.close();
  }
});

test("kirby-hook.mjs exits 0 immediately when bridge is offline", async () => {
  const res = await runHookSubprocess(["--port", "1", "--harness", "codex"], {
    hook_event_name: "PostToolUse",
    session_id: "offline-test",
    tool_name: "Bash",
  });
  assert.equal(res.code, 0);
  assert.equal(res.stdout, "");
});

test("live transcript discovery and view switches preserve hook workers and reconcile their native IDs", async (t) => {
  const sessionsDir = fs.mkdtempSync(path.join(os.tmpdir(), "kirby-mixed-ingest-"));
  const srv = await startServer({ port: 0, noSidebar: true, quiet: true, harness: "codex", sessionsDir });
  t.after(async () => {
    await srv.close();
    fs.rmSync(sessionsDir, { recursive: true, force: true });
  });
  const rootId = "11111111-1111-4111-8111-111111111111";
  const workerId = "22222222-2222-4222-8222-aaaa11112222";
  const otherRoot = "44444444-4444-4444-8444-444444444444";
  const event = (hook_event_name, extra = {}) => postJson(`${srv.url}/api/events`, {
    hook_event_name, harness: "codex", session_id: rootId, agent_id: workerId, ...extra,
  });
  await event("SubagentStart", { agent_name: "Hook Scout" });
  await event("PermissionRequest", { tool_name: "Bash" });
  const initial = srv.store.getSnapshot().agents[0];
  assert.equal(initial.id, workerId);
  assert.equal(initial.needsApproval, true);

  fs.cpSync(CODEX_FIXTURES, sessionsDir, { recursive: true });
  const automatic = await postJson(`${srv.url}/api/sessions/select`, { sessionId: "auto" });
  assert.equal(automatic.status, 200);
  assert.ok(automatic.body.snapshot.agents.some((agent) => agent.id === workerId));

  const matching = await postJson(`${srv.url}/api/sessions/select`, { sessionId: rootId });
  const agents = matching.body.snapshot.agents;
  const scouts = agents.filter((agent) => agent.threadId === workerId || agent.id === workerId);
  assert.equal(scouts.length, 1);
  assert.equal(scouts[0].id, initial.id);
  assert.deepEqual(scouts[0].character, initial.character);
  assert.equal(scouts[0].needsApproval, true);
  assert.equal(scouts[0].state, "working");
  assert.match(scouts[0].resumeCommand, /codex resume/);
  assert.ok(scouts[0].history.includes("Verified all 30 primary cast permutations."));
  assert.equal(matching.body.snapshot.deliverables.filter((item) => item.agentId === workerId).length, 0);

  await event("SubagentStop", { summary: "Hook completion" });
  await event("SubagentStop", { summary: "Hook completion" });
  const town = await postJson(`${srv.url}/api/sessions/select`, { sessionId: "__all__" });
  assert.equal(town.status, 200);
  assert.equal(town.body.snapshot.agents.filter((item) => item.threadId === workerId).length, 1);

  const switched = await postJson(`${srv.url}/api/sessions/select`, { sessionId: otherRoot });
  assert.equal(switched.status, 200);
  assert.equal(switched.body.snapshot.sessionId, otherRoot);
  assert.deepEqual(switched.body.snapshot.agents.map((item) => item.threadId).sort(), [
    workerId,
    "55555555-5555-4555-8555-cccc55556666",
  ]);
  assert.equal(switched.body.snapshot.deliverables.length, 1);
  assert.equal(switched.body.snapshot.deliverables[0].summary, "Hook completion");

  const controller = new AbortController();
  try {
    const stream = await fetch(`${srv.url}/events`, { signal: controller.signal });
    const reader = stream.body.getReader();
    const decoder = new TextDecoder();
    let frame = "";
    while (!frame.includes("\n\n")) {
      const { value, done } = await reader.read();
      assert.equal(done, false);
      frame += decoder.decode(value, { stream: true });
    }
    const snapshot = JSON.parse(frame.split("\n\n")[0].slice("data: ".length));
    assert.equal(snapshot.type, "snapshot");
    assert.deepEqual(snapshot.agents, switched.body.snapshot.agents);
    assert.deepEqual(snapshot.deliverables, switched.body.snapshot.deliverables);
  } finally {
    controller.abort();
  }
});

test("a hook arriving after a transcript completion adopts the existing worker and delivery", async (t) => {
  const srv = await startServer({ port: 0, noSidebar: true, quiet: true, harness: "codex", sessionsDir: CODEX_FIXTURES });
  t.after(() => srv.close());
  const rootId = "11111111-1111-4111-8111-111111111111";
  const workerId = "22222222-2222-4222-8222-aaaa11112222";
  const selected = await postJson(`${srv.url}/api/sessions/select`, { sessionId: rootId });
  const fallback = selected.body.snapshot.agents.find((agent) => agent.threadId === workerId);
  assert.equal(fallback.state, "completed");
  const completion = await postJson(`${srv.url}/api/events`, {
    hook_event_name: "SubagentStop", harness: "codex", session_id: rootId, agent_id: workerId,
    summary: "Verified all 30 primary cast permutations.",
  });
  assert.equal(completion.status, 200);
  assert.equal(completion.body.agentId, fallback.id);
  let snapshot = srv.store.getSnapshot();
  assert.equal(snapshot.agents.filter((agent) => agent.threadId === workerId).length, 1);
  assert.equal(snapshot.deliverables.filter((item) => item.agentId === fallback.id).length, 1);

  await postJson(`${srv.url}/api/events`, {
    hook_event_name: "SessionStart", harness: "gemini-cli", session_id: workerId,
  });
  snapshot = srv.store.getSnapshot();
  const nativeIdMatches = snapshot.agents.filter((agent) => agent.threadId === workerId);
  assert.deepEqual(nativeIdMatches.map((agent) => agent.harness).sort(), ["codex", "gemini-cli"]);
  assert.equal(new Set(nativeIdMatches.map((agent) => agent.id)).size, 2);
});

test("a newer transcript completion fills a missing terminal hook on the same worker", async (t) => {
  const sessionsDir = fs.mkdtempSync(path.join(os.tmpdir(), "kirby-missing-stop-"));
  const srv = await startServer({ port: 0, noSidebar: true, quiet: true, harness: "codex", sessionsDir });
  t.after(async () => {
    await srv.close();
    fs.rmSync(sessionsDir, { recursive: true, force: true });
  });
  const rootId = "11111111-1111-4111-8111-111111111111";
  const workerId = "22222222-2222-4222-8222-aaaa11112222";
  await postJson(`${srv.url}/api/events`, {
    hook_event_name: "SubagentStart", harness: "codex", session_id: rootId, agent_id: workerId,
  });
  fs.cpSync(CODEX_FIXTURES, sessionsDir, { recursive: true });
  const dayDir = path.join(sessionsDir, "2026", "12", "28");
  const workerFile = fs.readdirSync(dayDir).find((file) => file.endsWith(`${workerId}.jsonl`));
  await sleep(10);
  const summary = "Recovered the missing completion from the live transcript";
  fs.appendFileSync(path.join(dayDir, workerFile), JSON.stringify({
    type: "event_msg",
    timestamp: new Date().toISOString(),
    payload: { type: "task_complete", last_agent_message: summary },
  }) + "\n");
  const { body } = await postJson(`${srv.url}/api/sessions/select`, { sessionId: rootId });
  const worker = body.snapshot.agents.find((agent) => agent.id === workerId);
  assert.equal(worker.state, "completed");
  assert.deepEqual(body.snapshot.deliverables.filter((item) => item.agentId === workerId).map((item) => item.summary), [summary]);

  const secondSummary = "Finished another turn with transcript fallback";
  await sleep(10);
  const interactionAt = Date.now();
  fs.appendFileSync(path.join(dayDir, workerFile), [
    {
      type: "event_msg",
      timestamp: new Date(interactionAt).toISOString(),
      payload: { type: "sub_agent_activity", agent_thread_id: workerId, agent_path: "root/scout", kind: "interacted" },
    },
    {
      type: "event_msg",
      timestamp: new Date(interactionAt + 1).toISOString(),
      payload: { type: "task_complete", last_agent_message: secondSummary },
    },
  ].map((record) => JSON.stringify(record)).join("\n") + "\n");
  const deliveries = async () => {
    const selected = await postJson(`${srv.url}/api/sessions/select`, { sessionId: rootId });
    return selected.body.snapshot.deliverables.filter((item) => item.agentId === workerId).map((item) => item.summary);
  };
  assert.deepEqual(await deliveries(), [secondSummary, summary]);
  await postJson(`${srv.url}/api/sessions/select`, { sessionId: "44444444-4444-4444-8444-444444444444" });
  assert.deepEqual(await deliveries(), [secondSummary, summary]);
});

test("--redact hides prompts, errors, commands, and file paths while keeping collision detection working", () => {
  const secretPrompt = "SUPER_SECRET_TOKEN_XYZ_999";
  const secretPath = "/home/user/private-repo/secrets/prod-key.env";
  const store = createSessionStore({ redact: true });

  store.spawnAgent({
    id: "a1",
    name: "Agent 1",
    harness: "codex",
    task: secretPrompt,
    text: secretPrompt,
    resumeCommand: `codex resume ${secretPrompt}`,
    sessionPath: secretPath,
    filesTouched: [secretPath],
    editingFiles: [secretPath],
  });
  store.spawnAgent({
    id: "a2",
    name: "Agent 2",
    harness: "claude-code",
    task: secretPrompt,
    filesTouched: [secretPath],
    editingFiles: [secretPath],
  });
  store.pushAgentText("a1", `Output with ${secretPrompt}`);
  store.failAgent("a1", `Failed with ${secretPrompt}`);

  const snap = store.getSnapshot();
  const serialized = JSON.stringify(snap);
  assert.equal(snap.redact, true);
  assert.equal(serialized.includes(secretPrompt), false);
  assert.equal(serialized.includes("prod-key.env"), false);
  assert.equal(snap.agents[0].filesTouched[0], redactPath(secretPath));
  assert.equal(snap.agents[0].task, redactText(secretPrompt));
  assert.equal(snap.deliverables[0].error, "[redacted]");
});

test("webhook notifier formats Discord/Slack/Telegram/generic payloads and enforces cooldown", async () => {
  const received = [];
  const mockServer = http.createServer((req, res) => {
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      received.push({ url: req.url, body: JSON.parse(body) });
      res.writeHead(200);
      res.end("ok");
    });
  });
  await new Promise((resolve) => mockServer.listen(0, "127.0.0.1", () => resolve(undefined)));
  const addr = /** @type {import("node:net").AddressInfo} */ (mockServer.address());

  try {
    const notifier = createWebhookNotifier({
      webhookUrl: `http://127.0.0.1:${addr.port}/hook`,
      cooldownMs: 60000,
    });
    const r1 = await notifier.notify({
      type: "needs_approval",
      agent: { id: "w1", name: "Kirby Dev", harness: "codex" },
      detail: "rm -rf dist",
    });
    const r2 = await notifier.notify({
      type: "needs_approval",
      agent: { id: "w1", name: "Kirby Dev", harness: "codex" },
      detail: "rm -rf dist",
    });
    assert.equal(r1.sent, true);
    assert.equal(r2.sent, false);
    assert.equal(r2.skipped, "cooldown");
    assert.equal(received.length, 1);
    assert.equal(received[0].body.source, "kirby-agents");
    assert.match(received[0].body.message, /Kirby Dev/);
  } finally {
    await new Promise((resolve) => mockServer.close(resolve));
  }
});
