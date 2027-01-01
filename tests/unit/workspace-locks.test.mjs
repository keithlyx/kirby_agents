import test from "node:test";
import assert from "node:assert/strict";
import { createSessionStore } from "../../server/session-store.mjs";
import { ingestHookEvent } from "../../server/hook-ingest.mjs";

function harness() {
  const store = createSessionStore();
  function event(sessionId, eventName, cwd, file, options = {}) {
    const { mode = "block", tool = "Edit", toolId = "", guard } = options;
    return ingestHookEvent(store, {
      harness: "codex", session_id: sessionId, hook_event_name: eventName,
      ...(cwd ? { cwd } : {}), tool_name: tool,
      ...(file ? { tool_input: { file_path: file } } : {}),
      ...(toolId ? { tool_use_id: toolId } : {}),
      ...(guard ? { kirby_guard_mode: guard } : {}),
    }, { collisionMode: mode });
  }
  function check(filePath, cwd = "", agentId = "observer") {
    return store.checkFileLock({ filePath, cwd, agentId });
  }
  return { store, event, check };
}

test("block mode scopes active edits to full workspace file identities", () => {
  const { store, event, check } = harness();
  assert.deepEqual(event("a", "PreToolUse", "/work/alpha", "src/app.js").conflicts, []);
  assert.equal(check("/work/alpha/src/app.js").locked, true);
  assert.equal(check("src/app.js", "/work/beta").locked, false);
  assert.equal(check("src/app.js").locked, false, "unknown relative paths are ambiguous");
  assert.deepEqual(event("b", "PreToolUse", "/work/beta", "src/app.js").conflicts, []);
  assert.deepEqual(store.getFileCollisions(), [], "different workspaces do not collide in the display");
  const conflict = event("c", "PreToolUse", "/work/alpha", "/work/alpha/src/./app.js");
  assert.equal(conflict.collisionMode, "block");
  assert.deepEqual(conflict.conflicts.map((c) => c.id), ["a"]);
  assert.match(conflict.collisionWarning, /Coordinate/);
  event("a", "PostToolUse", "/work/alpha", "src/app.js");
  assert.equal(check("/work/alpha/src/app.js").locked, false, "denied edit never owns a lock");
  assert.equal(check("/work/beta/src/app.js").locked, true);
});

test("Windows paths resolve with Windows case and separators on either host", () => {
  const { event, check } = harness();
  event("a", "PreToolUse", "C:\\Work\\Alpha", "src\\App.ts");
  assert.equal(check("c:\\work\\alpha\\src\\app.ts").locked, true);
  assert.equal(check("src\\App.ts", "C:\\Work\\Beta").locked, false);
  assert.equal(event("b", "PreToolUse", "C:\\WORK\\ALPHA", "C:\\work\\alpha\\src\\app.ts").conflicts[0].id, "a");
  event("a", "PostToolUse", "C:\\Work\\Alpha", "src\\App.ts");
  assert.equal(check("C:\\work\\alpha\\src\\app.ts").locked, false);
  event("unc", "PreToolUse", "\\\\server\\share\\repo", "src\\x.ts");
  assert.equal(check("\\\\SERVER\\SHARE\\repo\\src\\x.ts").locked, true);
});

test("file URIs and native Windows paths share lock identities", () => {
  const { store, check } = harness();
  store.spawnAgent({ id: "a", name: "Alice" });
  assert.equal(store.beginEditLock("a", {
    files: ["file:///C:/Work/Alpha/src/My%20File.ts", "file://server/share/repo/a%23b.ts"],
    toolId: "one",
  }), true);
  assert.equal(check("c:\\work\\alpha\\src\\my file.ts").locked, true);
  assert.equal(check("\\\\SERVER\\SHARE\\repo\\a#b.ts").locked, true);
  assert.equal(check("src/My File.ts", "file:///C:/Work/Alpha").locked, true);
  assert.equal(check("repo/a#b.ts", "file://server/share").locked, true);
  assert.equal(check("file:///C:/Work/Alpha/src/bad%0Afile.ts").locked, false);
  assert.equal(check("file:///C:/Work/Alpha/src/bad%ZZ.ts").locked, false);
  assert.equal(store.releaseEditLock("a", { toolId: "one" }), true);
  assert.deepEqual(check("c:\\work\\alpha\\src\\my file.ts"), {
    file: "alpha/src/my file.ts", locked: false, conflicts: [],
  });
  assert.equal(store.releaseEditLock("a", { toolId: "one" }), false);
});

test("lock registry follows agent lifecycle and keeps independent tool locks", () => {
  for (const finish of [
    (store) => store.completeAgent("a"),
    (store) => store.failAgent("a"),
    (store) => store.recallAgent("a"),
    (store) => store.setAgentState("a", "resting"),
    (store) => store.removeAgents(["a"]),
    (store) => store.resetSession(),
  ]) {
    const store = createSessionStore();
    store.spawnAgent({ id: "a", name: "Alice" });
    assert.equal(store.beginEditLock("missing", { files: ["/repo/a"] }), false);
    store.beginEditLock("a", { files: ["/repo/a"], toolId: "one" });
    store.beginEditLock("a", { files: ["/repo/b"], toolId: "two" });
    const conflict = store.checkFileLock({ filePath: "/repo/a" });
    assert.deepEqual(Object.keys(conflict).sort(), ["conflicts", "file", "locked"]);
    assert.deepEqual(Object.keys(conflict.conflicts[0]).sort(), [
      "activity", "character", "editing", "harness", "id", "name", "state",
    ]);
    assert.equal(store.releaseEditLock("a", { toolId: "one" }), true);
    assert.equal(store.checkFileLock({ filePath: "/repo/a" }).locked, false);
    assert.equal(store.checkFileLock({ filePath: "/repo/b" }).locked, true);
    finish(store);
    assert.equal(store.checkFileLock({ filePath: "/repo/b" }).locked, false);
    assert.equal(store.releaseEditLock("a", { toolId: "two" }), false);
  }
});

test("reads are visible as touches and each edit releases on completion, denial or stop", () => {
  const { store, event, check } = harness();
  event("a", "PreToolUse", "/repo", "src/a.js", { tool: "Read" });
  event("a", "PostToolUse", "/repo", "src/a.js", { tool: "Read" });
  assert.equal(check("src/a.js", "/repo").locked, false);
  assert.ok(store.getSnapshot().agents[0].filesTouched.includes("src/a.js"));
  event("a", "PreToolUse", "/repo", "src/a.js", { toolId: "one" });
  event("a", "PreToolUse", "/repo", "src/b.js", { toolId: "two" });
  event("a", "PostToolUse", "/repo", "src/a.js", { toolId: "one" });
  assert.equal(check("src/a.js", "/repo").locked, false);
  assert.equal(check("src/b.js", "/repo").locked, true);
  event("a", "PermissionDenied", "/repo", "src/b.js", { toolId: "two" });
  assert.equal(check("src/b.js", "/repo").locked, false);
  event("a", "PreToolUse", "/repo", "src/c.js", { toolId: "three" });
  event("a", "PostToolUseFailure", "/repo", "src/c.js", { toolId: "three" });
  assert.equal(check("src/c.js", "/repo").locked, false);
  event("a", "PreToolUse", "/repo", "src/d.js");
  event("a", "PermissionRequest", "/repo", "src/d.js");
  assert.equal(check("src/d.js", "/repo").locked, false);
  event("a", "PreToolUse", "/repo", "src/e.js");
  event("a", "Stop", "/repo", "");
  assert.equal(check("src/e.js", "/repo").locked, false);
});

test("warn permits concurrent edits, off skips checks and server block cannot be weakened", () => {
  const { event, check } = harness();
  event("a", "PreToolUse", "/repo", "a.js");
  const warning = event("b", "PreToolUse", "/repo", "a.js", { mode: "warn" });
  assert.equal(warning.conflicts.length, 1);
  assert.equal(warning.collisionMode, "warn");
  assert.equal(check("a.js", "/repo").conflicts.length, 2);
  const off = event("c", "PreToolUse", "/repo", "a.js", { mode: "off" });
  assert.deepEqual(off.conflicts, []);
  const blocked = event("d", "PreToolUse", "/repo", "a.js", { mode: "block", guard: "off" });
  assert.equal(blocked.collisionMode, "block");
  assert.equal(blocked.conflicts.length, 3);
  assert.equal(check("a.js", "/repo").conflicts.length, 3);
  const override = event("e", "PreToolUse", "/repo", "a.js", { mode: "warn", guard: "block" });
  assert.equal(override.collisionMode, "block");
  assert.equal(check("a.js", "/repo").conflicts.length, 3);
});
