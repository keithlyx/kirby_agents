import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { MCP_APP_MIME, MCP_APP_URI } from "../../server/mcp-app-ui.mjs";
import { handleMessage } from "../../server/mcp.mjs";
import { startServer } from "../../server/server.mjs";
import { runDoctor, runSetup } from "../../server/setup-cli.mjs";

function makeTmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

async function rpc(msg) {
  const replies = [];
  await handleMessage({ jsonrpc: "2.0", ...msg }, (r) => replies.push(r));
  return replies[0];
}

test("release archive carries runnable hooks, MCP, and the integrations written by setup", async (t) => {
  const temp = makeTmpDir("kirby-release-");
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const checkout = path.resolve(process.cwd());
  const source = path.join(temp, "source");
  const extracted = path.join(temp, "extracted");
  const home = path.join(temp, "home");
  fs.mkdirSync(source);
  fs.mkdirSync(extracted);
  for (const entry of [
    "server", "public", "scripts", "skills", "hooks", "plugins", "opencode-plugin",
    ".codex-plugin", ".mcp.json", "docs", "package.json", "README.md", "LICENSE",
  ]) {
    fs.cpSync(path.join(checkout, entry), path.join(source, entry), { recursive: true });
  }
  fs.writeFileSync(path.join(source, "docs", "private.local.md"), "private notes");
  execFileSync(process.execPath, [path.join(source, "scripts", "pack-release.mjs")]);
  const dist = path.join(source, "dist");
  const archive = fs.readdirSync(dist).find((entry) => entry.endsWith(".tar.gz"));
  assert.ok(archive);
  execFileSync("tar", ["-xzf", path.join(dist, archive), "-C", extracted]);
  const readConfig = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
  const plugin = readConfig(path.join(extracted, ".codex-plugin", "plugin.json"));
  const hookConfig = readConfig(path.join(extracted, plugin.hooks));
  const mcpConfig = readConfig(path.join(extracted, plugin.mcpServers));
  assert.equal(fs.existsSync(path.join(extracted, "docs", "private.local.md")), false);
  const hookArgs = Object.values(hookConfig.hooks).flat().flatMap((group) => group.hooks);
  assert.ok(hookArgs.length > 0);
  const relays = new Set();
  for (const { command } of hookArgs) {
    const [, relay] = command.match(/"\${PLUGIN_ROOT}\/([^"]+)"/);
    assert.ok(fs.existsSync(path.join(extracted, relay)));
    relays.add(relay);
  }
  assert.deepEqual([...relays], ["hooks/kirby-hook.mjs"]);
  for (const { args } of Object.values(mcpConfig.mcpServers)) {
    const entry = args[0].replace("${PLUGIN_ROOT}/", "");
    execFileSync(process.execPath, ["--check", path.join(extracted, entry)]);
  }
  const { runSetup: packagedSetup } = await import(pathToFileURL(path.join(extracted, "server", "setup-cli.mjs")).href);
  const dryRun = packagedSetup({ homeDir: home, harness: "codex,claude-code,antigravity,opencode", dryRun: true });
  assert.ok(dryRun.changes.length > 0);
  assert.equal(fs.existsSync(home), false);
  packagedSetup({ homeDir: home, harness: "codex,claude-code,antigravity,opencode" });
  const openCode = readConfig(path.join(home, ".config", "opencode", "opencode.json"));
  for (const target of openCode.plugins) {
    const manifest = readConfig(path.join(target, "package.json"));
    assert.ok(fs.existsSync(path.join(target, manifest.exports["."])));
  }

  const { startServer: packagedServer } = await import(pathToFileURL(path.join(extracted, "server", "server.mjs")).href);
  const srv = await packagedServer({ port: 0, noSidebar: true, quiet: true, harness: "codex", sessionsDir: path.join(home, "sessions") });
  try {
    const health = await fetch(`${srv.url}/api/health`);
    assert.equal(health.status, 200);
    const relay = spawn(process.execPath, [
      path.join(extracted, [...relays][0]), "--port", String(srv.port), "--harness", "codex",
    ], { stdio: ["pipe", "ignore", "inherit"] });
    const exited = once(relay, "close");
    relay.stdin.end(JSON.stringify({ hook_event_name: "SessionStart", session_id: "release-hook-test" }));
    assert.equal((await exited)[0], 0);
    assert.equal(srv.store.getSnapshot().agents[0]?.id, "release-hook-test");
  } finally {
    await srv.close();
  }
});

test("MCP server advertises resources, MCP App ui:// plaza HTML with zero XSS sinks, and Antigravity/OpenAI tool metadata", async () => {
  const init = await rpc({ id: 1, method: "initialize", params: { protocolVersion: "2026-01-26" } });
  assert.equal(init.result.capabilities.resources !== undefined, true);
  assert.equal(init.result.serverInfo.version, "1.1.0");

  const resList = await rpc({ id: 2, method: "resources/list" });
  assert.equal(resList.result.resources.length, 1);
  assert.equal(resList.result.resources[0].uri, MCP_APP_URI);
  assert.equal(resList.result.resources[0].mimeType, MCP_APP_MIME);

  const resRead = await rpc({ id: 3, method: "resources/read", params: { uri: MCP_APP_URI } });
  const html = resRead.result.contents[0].text;
  assert.match(html, /Kirby Agents Plaza/);
  assert.equal(/\.innerHTML\b|\.outerHTML\b|insertAdjacentHTML|document\.write|\beval\s*\(|new\s+Function\s*\(/.test(html), false);

  const tools = await rpc({ id: 4, method: "tools/list" });
  const names = tools.result.tools.map((t) => t.name);
  for (const expected of [
    "kirby_agents_status",
    "kirby_agents_demo",
    "kirby_list_active_agents",
    "kirby_check_file_lock",
    "kirby_open_plaza",
  ]) {
    assert.ok(names.includes(expected), `Missing tool ${expected}`);
  }
  const openPlaza = tools.result.tools.find((t) => t.name === "kirby_open_plaza");
  assert.equal(openPlaza._meta.ui.resourceUri, MCP_APP_URI);
  assert.equal(openPlaza._meta["openai/outputTemplate"], MCP_APP_URI);
  assert.ok(Array.isArray(openPlaza._meta["com.google.antigravity/ui"].entrypoints));
});

test("setup-cli installs idempotently across Codex, Claude Code, Antigravity, OpenCode with backups and clean uninstall", async () => {
  const home = makeTmpDir("kirby-home-");
  const repoRoot = path.resolve(process.cwd());
  try {
    // Seed existing harness config dirs & pre-existing user entries
    fs.mkdirSync(path.join(home, ".codex"), { recursive: true });
    fs.writeFileSync(path.join(home, ".codex", "config.toml"), "[user]\nname = \"dev\"\n", "utf8");
    fs.writeFileSync(path.join(home, ".codex", "hooks.json"), JSON.stringify({
      hooks: { Stop: [{ hooks: [{ type: "command", command: "echo user-hook" }] }] },
    }, null, 2), "utf8");

    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(home, ".claude", "settings.json"), JSON.stringify({
      statusLine: "echo status",
      hooks: { Stop: [{ hooks: [{ type: "command", command: "echo claude-hook" }] }] },
    }, null, 2), "utf8");

    fs.mkdirSync(path.join(home, ".gemini", "antigravity"), { recursive: true });
    fs.writeFileSync(path.join(home, ".gemini", "antigravity", "mcp_config.json"), JSON.stringify({
      mcpServers: { other: { command: "echo" } },
    }, null, 2), "utf8");

    fs.mkdirSync(path.join(home, ".config", "opencode"), { recursive: true });
    fs.writeFileSync(path.join(home, ".config", "opencode", "opencode.json"), JSON.stringify({
      plugins: ["existing-plugin"],
    }, null, 2), "utf8");

    // 1. First install
    const r1 = runSetup({ action: "setup", harness: "all", homeDir: home, repoRoot, port: 8793 });
    assert.ok(r1.changes.length >= 5);
    assert.ok(fs.existsSync(path.join(home, ".codex", "config.toml.kirby-agents.bak")));

    // 2. Idempotent re-run produces zero changes
    const r2 = runSetup({ action: "setup", harness: "all", homeDir: home, repoRoot, port: 8793 });
    assert.equal(r2.changes.length, 0);

    // 3. Doctor sees all harnesses configured
    const doc = await runDoctor({ homeDir: home, repoRoot, port: 1 });
    assert.equal(doc.harnesses.codex.mcpConfigured, true);
    assert.equal(doc.harnesses.codex.hooksConfigured, true);
    assert.equal(doc.harnesses["claude-code"].hooksConfigured, true);
    assert.equal(doc.harnesses.antigravity.mcpConfigured, true);
    assert.equal(doc.harnesses.antigravity.hooksConfigured, true);
    assert.equal(doc.harnesses.opencode.pluginConfigured, true);

    // 4. Uninstall cleanly removes ONLY Kirby entries and keeps user config intact
    const u = runSetup({ action: "uninstall", harness: "all", homeDir: home, repoRoot, port: 8793 });
    assert.ok(u.changes.length >= 5);

    const codexToml = fs.readFileSync(path.join(home, ".codex", "config.toml"), "utf8");
    assert.match(codexToml, /name = "dev"/);
    assert.equal(codexToml.includes("kirby-agents"), false);

    const claudeCfg = JSON.parse(fs.readFileSync(path.join(home, ".claude", "settings.json"), "utf8"));
    assert.equal(claudeCfg.statusLine, "echo status");
    assert.equal(JSON.stringify(claudeCfg).includes("kirby-hook.mjs"), false);
    assert.match(JSON.stringify(claudeCfg), /claude-hook/);

    const agvMcp = JSON.parse(fs.readFileSync(path.join(home, ".gemini", "antigravity", "mcp_config.json"), "utf8"));
    assert.ok(agvMcp.mcpServers.other);
    assert.equal(agvMcp.mcpServers["kirby-agents"], undefined);

    const ocCfg = JSON.parse(fs.readFileSync(path.join(home, ".config", "opencode", "opencode.json"), "utf8"));
    assert.deepEqual(ocCfg.plugins, ["existing-plugin"]);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("setup and uninstall reject invalid config before writing any targeted file", (t) => {
  const homeDir = makeTmpDir("kirby-config-preflight-");
  t.after(() => fs.rmSync(homeDir, { recursive: true, force: true }));
  const codex = path.join(homeDir, ".codex");
  const claude = path.join(homeDir, ".claude");
  fs.mkdirSync(codex);
  fs.mkdirSync(claude);
  const toml = path.join(codex, "config.toml");
  const config = path.join(claude, "settings.json");
  const original = '[mcp_servers.kirby-agents]\ncommand = "node"\n';
  fs.writeFileSync(toml, original);

  for (const invalid of ["{", "null", "[]", '{"hooks": []}']) {
    fs.writeFileSync(config, invalid);
    for (const action of ["setup", "uninstall"]) {
      assert.throws(() => runSetup({ action, homeDir }), /settings\.json/);
      assert.equal(fs.readFileSync(config, "utf8"), invalid);
      assert.equal(fs.readFileSync(toml, "utf8"), original);
      assert.deepEqual(fs.readdirSync(codex), ["config.toml"]);
      assert.deepEqual(fs.readdirSync(claude), ["settings.json"]);
    }
  }
  fs.unlinkSync(config);
  fs.mkdirSync(config);
  assert.throws(() => runSetup({ homeDir }), /settings\.json/);
  assert.equal(fs.readFileSync(toml, "utf8"), original);
});

test("uninstall preserves files without Kirby entries byte for byte", (t) => {
  const homeDir = makeTmpDir("kirby-uninstall-noop-");
  t.after(() => fs.rmSync(homeDir, { recursive: true, force: true }));
  const configs = new Map([
    [".codex/config.toml", '[user]\nname = "dev"\n\n\n'],
    [".codex/hooks.json", '{"hooks":{"Stop":[{"hooks":[{"command":"node ./my-hook-entry.mjs"}]}]}}'],
    [".claude/settings.json", '{"statusLine":"keep me"}'],
    [".gemini/antigravity/mcp_config.json", '{}'],
    [".config/opencode/opencode.json", '{"plugins":["my-opencode-plugin"]}'],
  ]);
  for (const [relative, text] of configs) {
    const file = path.join(homeDir, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  assert.deepEqual(runSetup({ action: "uninstall", homeDir }).changes, []);
  for (const [relative, text] of configs) {
    const file = path.join(homeDir, relative);
    assert.equal(fs.readFileSync(file, "utf8"), text);
    assert.equal(fs.existsSync(`${file}.kirby-agents.bak`), false);
  }
});

test("setup replaces legacy Codex subtables and escapes paths in TOML", (t) => {
  const homeDir = makeTmpDir("kirby-toml-subtables-");
  t.after(() => fs.rmSync(homeDir, { recursive: true, force: true }));
  const codex = path.join(homeDir, ".codex");
  fs.mkdirSync(codex);
  const config = path.join(codex, "config.toml");
  fs.writeFileSync(config, [
    '[mcp_servers.kirby-agents]', 'command = "old"',
    '[mcp_servers.kirby-agents.env]', 'OLD = "yes"',
    '[mcp_servers.other]', 'command = "keep"', '',
  ].join("\n"));
  const repoRoot = path.join(homeDir, 'repo "quoted"');
  runSetup({ homeDir, repoRoot, harness: "codex", installHooks: false });
  const result = fs.readFileSync(config, "utf8");
  assert.doesNotMatch(result, /kirby-agents\.env|OLD =/);
  assert.match(result, /\[mcp_servers\.other\]\ncommand = "keep"/);
  const args = result.match(/^args = (.+)$/m)?.[1];
  assert.deepEqual(JSON.parse(args), [path.join(repoRoot, "server", "mcp.mjs").replaceAll("\\", "/")]);
  assert.deepEqual(runSetup({ homeDir, repoRoot, harness: "codex", installHooks: false }).changes, []);
});

test("doctor identifies only the configured Kirby OpenCode plugin", async (t) => {
  const homeDir = makeTmpDir("kirby-doctor-plugin-");
  t.after(() => fs.rmSync(homeDir, { recursive: true, force: true }));
  const dir = path.join(homeDir, ".config", "opencode");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "opencode.json");
  fs.writeFileSync(file, JSON.stringify({ plugins: ["my-opencode-plugin"] }));
  assert.equal((await runDoctor({ homeDir, port: 1 })).harnesses.opencode.pluginConfigured, false);
  fs.writeFileSync(file, JSON.stringify({ plugins: ["opencode-kirby-agents"] }));
  assert.equal((await runDoctor({ homeDir, port: 1 })).harnesses.opencode.pluginConfigured, true);
});

test("MCP stdio server end-to-end serves kirby_open_plaza, kirby_list_active_agents, and kirby_check_file_lock", async (t) => {
  const sessionsDir = makeTmpDir("kirby-mcp-sessions-");
  t.after(() => fs.rmdirSync(sessionsDir));
  const srv = await startServer({ port: 0, noSidebar: true, quiet: true, harness: "codex", sessionsDir });
  srv.store.spawnAgent({
    id: "editor-1",
    name: "Editor Kirby",
    harness: "codex",
    filesTouched: ["server/session-store.mjs"],
    editingFiles: ["server/session-store.mjs"],
  });
  srv.store.beginEditLock("editor-1", { cwd: "/work/kirby", files: ["server/session-store.mjs"] });
  srv.store.spawnAgent({
    id: "approver-1",
    name: "Approval Waddle",
    harness: "antigravity",
    needsApproval: true,
    approvalPrompt: "Allow bash?",
    activity: "waiting",
  });

  const mcpScript = path.resolve(process.cwd(), "server", "mcp.mjs");
  const child = spawn(process.execPath, [mcpScript], {
    env: { ...process.env, KIRBY_AGENTS_PORT: String(srv.port) },
    stdio: ["pipe", "pipe", "pipe"],
  });

  const pending = new Map();
  let buf = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        const resolver = pending.get(msg.id);
        if (resolver) {
          pending.delete(msg.id);
          resolver(msg);
        }
      } catch {
        /* ignore non-JSON */
      }
    }
  });

  function sendRpc(id, method, params = {}) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`MCP RPC timeout on ${method}`));
      }, 4000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });
  }

  try {
    const init = await sendRpc(1, "initialize", { protocolVersion: "2026-01-26" });
    assert.equal(init.result.serverInfo.version, "1.1.0");

    const plaza = await sendRpc(2, "tools/call", { name: "kirby_open_plaza", arguments: {} });
    assert.ok(plaza.result.structuredContent.agents.length >= 2);
    assert.ok(plaza.result.structuredContent.needsApprovalCount >= 1);

    const attn = await sendRpc(3, "tools/call", {
      name: "kirby_list_active_agents",
      arguments: { attentionOnly: true },
    });
    assert.equal(attn.result.structuredContent.count, 1);
    assert.equal(attn.result.structuredContent.agents[0].id, "approver-1");

    const lock = await sendRpc(4, "tools/call", {
      name: "kirby_check_file_lock",
      arguments: { filePath: "server/session-store.mjs", cwd: "/work/kirby", agentId: "other-agent" },
    });
    assert.equal(lock.result.structuredContent.locked, true);
    assert.equal(lock.result.structuredContent.conflicts[0].id, "editor-1");
  } finally {
    child.kill("SIGTERM");
    await srv.close();
  }
});
