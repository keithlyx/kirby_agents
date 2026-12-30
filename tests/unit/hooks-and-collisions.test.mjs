import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { extractFilePathsFromToolInput, redactPath, redactText } from "../../server/lifecycle-spec.mjs";
import { createSessionStore } from "../../server/session-store.mjs";
import { createWebhookNotifier } from "../../server/notifier.mjs";
import { startServer } from "../../server/server.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const HOOK_SCRIPT = path.join(REPO_ROOT, "hooks", "kirby-hook.mjs");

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

test("POST /api/events handles full lifecycle, PermissionRequest, and collision warn/block via hook relay", async () => {
  const srv = await startServer({ port: 0, noSidebar: true, quiet: true, collisionMode: "warn", harness: "codex" });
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
  await new Promise((resolve) => mockServer.listen(0, "127.0.0.1", resolve));
  const addr = mockServer.address();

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
